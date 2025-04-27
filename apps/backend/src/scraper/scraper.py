import aiohttp
import asyncio
from bs4 import BeautifulSoup
import json
import logging
from urllib.parse import urljoin, urlparse
import xml.etree.ElementTree as ET
from typing import Set, Dict, List, Optional
import re
import os
from dotenv import load_dotenv
import psycopg2
from psycopg2.extras import RealDictCursor
from datetime import datetime
import time
from dataclasses import dataclass, field
from typing import Optional
import random

# Load environment variables
load_dotenv()

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@dataclass
class ScraperConfig:
    BASE_URL: str = "https://www.brighamandwomens.org"
    SITEMAP_URL: str = f"{BASE_URL}/sitemap.xml"
    BATCH_SIZE: int = 10
    MIN_RATE_LIMIT_DELAY: float = 0.3  # minimum seconds between requests
    MAX_RATE_LIMIT_DELAY: float = 1.0  # maximum seconds between requests
    MAX_RETRIES: int = 3
    RETRY_DELAY: float = 5.0  # seconds between retries
    OUTPUT_FILE: str = "enhanced_data.json"
    
    # URL patterns
    INCLUDE_PATTERNS: List[str] = field(default_factory=lambda: [
        r'/departments/',
        r'/services/',
        r'/centers/',
        r'/programs/',
        r'/clinical/',
        r'/treatment/',
        r'/conditions/'
    ])
    
    EXCLUDE_PATTERNS: List[str] = field(default_factory=lambda: [
        r'/search',
        r'/contact',
        r'/about',
        r'/news',
        r'/events',
        r'/giving',
        r'/careers',
        r'/media',
        r'/blog',
        r'/press',
        r'/pdf',
        r'/video',
        r'/image',
        r'/document',
        r'/form',
        r'/login',
        r'/register',
        r'/appointment',
        r'/schedule',
        r'/donate',
        r'/volunteer'
    ])

class HospitalScraper:
    def __init__(self, config: Optional[ScraperConfig] = None):
        self.config = config or ScraperConfig()
        self.visited_urls: Set[str] = set()
        self.data: Dict[str, Dict] = {}
        self.session = None
        self.db_conn = None
        self.last_request_time = 0
        
        # Load database credentials from environment variables
        db_config = {
            'dbname': os.getenv('POSTGRES_DB', 'postgres'),
            'user': os.getenv('POSTGRES_USER', 'postgres'),
            'password': os.getenv('POSTGRES_PASSWORD', 'postgres'),
            'host': os.getenv('POSTGRES_HOST', 'localhost'),
            'port': os.getenv('POSTGRES_PORT', '5432')
        }
        
        try:
            self.db_conn = psycopg2.connect(**db_config)
            logger.info("Successfully connected to database")
        except psycopg2.Error as e:
            logger.error(f"Database connection error: {e}")
            raise

    def get_random_delay(self) -> float:
        """Get a random delay between requests"""
        return random.uniform(self.config.MIN_RATE_LIMIT_DELAY, self.config.MAX_RATE_LIMIT_DELAY)

    def get_existing_departments(self) -> List[Dict]:
        """Get existing departments from database with error handling"""
        try:
            with self.db_conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute("""
                    SELECT d.id, d.name, d.description, d."phoneNumber" as phone_number, 
                           s.name as service_name
                    FROM "Department" d
                    LEFT JOIN "DepartmentServices" ds ON d.id = ds."departmentID"
                    LEFT JOIN "Service" s ON ds."serviceID" = s.id
                """)
                departments = cur.fetchall()
                
                # Group services by department
                dept_dict = {}
                for dept in departments:
                    if dept['id'] not in dept_dict:
                        dept_dict[dept['id']] = {
                            'id': dept['id'],
                            'name': dept['name'],
                            'description': dept['description'],
                            'phone_number': dept['phone_number'],
                            'services': []
                        }
                    if dept['service_name']:
                        dept_dict[dept['id']]['services'].append(dept['service_name'])
                
                return list(dept_dict.values())
        except psycopg2.Error as e:
            logger.error(f"Database query error: {e}")
            return []

    async def init_session(self):
        """Initialize aiohttp session with headers and retry logic"""
        self.session = aiohttp.ClientSession(headers={
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.5',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
        })

    async def close_session(self):
        """Close aiohttp session and database connection"""
        if self.session:
            await self.session.close()
        if self.db_conn:
            self.db_conn.close()

    def is_relevant_url(self, url: str) -> bool:
        """Check if URL is relevant based on patterns"""
        if not url.startswith(self.config.BASE_URL):
            return False
            
        if any(re.search(pattern, url) for pattern in self.config.EXCLUDE_PATTERNS):
            return False
            
        return any(re.search(pattern, url) for pattern in self.config.INCLUDE_PATTERNS)

    async def fetch_sitemap(self) -> List[str]:
        """Fetch and parse sitemap.xml with retry logic"""
        for attempt in range(self.config.MAX_RETRIES):
            try:
                async with self.session.get(self.config.SITEMAP_URL) as response:
                    if response.status == 200:
                        content = await response.text()
                        root = ET.fromstring(content)
                        urls = []
                        
                        for url in root.findall('.//{http://www.sitemaps.org/schemas/sitemap/0.9}url'):
                            loc = url.find('{http://www.sitemaps.org/schemas/sitemap/0.9}loc')
                            if loc is not None and loc.text:
                                urls.append(loc.text)
                        
                        logger.info(f"Found {len(urls)} URLs in sitemap")
                        return urls
                    else:
                        logger.warning(f"Failed to fetch sitemap (attempt {attempt + 1}): {response.status}")
            except Exception as e:
                logger.error(f"Error fetching sitemap (attempt {attempt + 1}): {str(e)}")
            
            if attempt < self.config.MAX_RETRIES - 1:
                await asyncio.sleep(self.config.RETRY_DELAY)
        
        return []

    async def fetch_page(self, url: str) -> str:
        """Fetch page content with random rate limiting and retry logic"""
        # Random rate limiting
        now = time.time()
        time_since_last_request = now - self.last_request_time
        if time_since_last_request < self.config.MIN_RATE_LIMIT_DELAY:
            delay = self.get_random_delay()
            await asyncio.sleep(delay)
        
        for attempt in range(self.config.MAX_RETRIES):
            try:
                async with self.session.get(url) as response:
                    if response.status == 200:
                        self.last_request_time = time.time()
                        return await response.text()
                    else:
                        logger.warning(f"Failed to fetch {url} (attempt {attempt + 1}): {response.status}")
            except Exception as e:
                logger.error(f"Error fetching {url} (attempt {attempt + 1}): {str(e)}")
            
            if attempt < self.config.MAX_RETRIES - 1:
                await asyncio.sleep(self.config.RETRY_DELAY)
        
        return ""

    def validate_department_info(self, info: Dict) -> bool:
        """Validate extracted department information"""
        required_fields = ['id', 'name', 'description', 'services']
        return all(field in info and info[field] for field in required_fields)

    def extract_department_info(self, html: str, url: str, existing_dept: Dict) -> Optional[Dict]:
        """Extract and validate department information from HTML"""
        try:
            soup = BeautifulSoup(html, 'html.parser')
            
            # Remove unwanted elements
            for element in soup.find_all(['script', 'style', 'nav', 'footer', 'header']):
                element.decompose()
                
            # Extract main content
            main_content = soup.find('main') or soup.find('article') or soup.find('div', class_='content')
            if not main_content:
                main_content = soup.find('body')
                
            if not main_content:
                return None
                
            # Extract description if missing or incomplete
            description = existing_dept['description']
            if not description or len(description) < 50:
                for p in main_content.find_all('p'):
                    text = p.get_text(strip=True)
                    if len(text) > 50:
                        description = text
                        break
                    
            # Extract additional services
            services = set(existing_dept['services'])
            for li in main_content.find_all('li'):
                text = li.get_text(strip=True)
                if len(text) > 10 and len(text) < 100:
                    services.add(text)
                    
            # Extract contact info if missing
            contact_info = {'phone': existing_dept['phone_number']}
            if not contact_info['phone']:
                for text in main_content.stripped_strings:
                    phone_match = re.search(r'\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}', text)
                    if phone_match:
                        contact_info['phone'] = phone_match.group()
                        break
                    
            dept_info = {
                'id': existing_dept['id'],
                'name': existing_dept['name'],
                'description': description,
                'services': list(services),
                'phone_number': contact_info['phone'],
                'url': url,
                'last_updated': datetime.now().isoformat()
            }
            
            if self.validate_department_info(dept_info):
                return dept_info
            return None
            
        except Exception as e:
            logger.error(f"Error extracting info from {url}: {str(e)}")
            return None

    async def process_url(self, url: str, existing_depts: List[Dict]):
        """Process a single URL with progress tracking"""
        if url in self.visited_urls or not self.is_relevant_url(url):
            return
            
        self.visited_urls.add(url)
        logger.info(f"Processing: {url}")
        
        html = await self.fetch_page(url)
        if not html:
            return
            
        # Check if URL matches any existing department
        for dept in existing_depts:
            if dept['name'].lower() in url.lower():
                dept_info = self.extract_department_info(html, url, dept)
                if dept_info:
                    self.data[dept['id']] = dept_info
                    logger.info(f"Enhanced info for: {dept['name']}")
                break

    async def scrape(self):
        """Main scraping function with progress tracking"""
        start_time = time.time()
        await self.init_session()
        try:
            # Get existing departments from database
            existing_depts = self.get_existing_departments()
            logger.info(f"Found {len(existing_depts)} existing departments")
            
            # Get URLs from sitemap
            urls = await self.fetch_sitemap()
            
            # Process URLs in batches
            total_urls = len(urls)
            processed_urls = 0
            
            for i in range(0, total_urls, self.config.BATCH_SIZE):
                batch = urls[i:i + self.config.BATCH_SIZE]
                tasks = [self.process_url(url, existing_depts) for url in batch]
                await asyncio.gather(*tasks)
                
                processed_urls += len(batch)
                progress = (processed_urls / total_urls) * 100
                logger.info(f"Progress: {progress:.1f}% ({processed_urls}/{total_urls} URLs)")
                
            # Save data
            output_path = os.path.join(os.path.dirname(__file__), self.config.OUTPUT_FILE)
            with open(output_path, 'w', encoding='utf-8') as f:
                json.dump(self.data, f, indent=2, ensure_ascii=False)
                
            elapsed_time = time.time() - start_time
            logger.info(f"Scraping completed in {elapsed_time:.1f} seconds")
            logger.info(f"Enhanced {len(self.data)} departments")
            
        finally:
            await self.close_session()

if __name__ == "__main__":
    scraper = HospitalScraper()
    asyncio.run(scraper.scrape()) 