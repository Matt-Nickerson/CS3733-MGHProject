import psycopg2
import os
from dotenv import load_dotenv
from urllib.parse import urlparse, parse_qs
import requests
import numpy as np
from typing import List, Tuple, Optional, Dict, Any
import time
import re
from collections import defaultdict

def clean_postgres_url(url):
    """Clean the Postgres URL to make it compatible with psycopg2."""
    if '?' not in url:
        return url
    
    parsed = urlparse(url)
    params = parse_qs(parsed.query)
    
    if 'schema' in params:
        params.pop('schema')
    
    query_string = '&'.join([f"{k}={v[0]}" for k, v in params.items()])
    clean_url = f"{parsed.scheme}://{parsed.netloc}{parsed.path}"
    if query_string:
        clean_url += f"?{query_string}"
    
    return clean_url

def format_vector_for_pgvector(vector):
    """Format a numpy array as a string that pgvector can understand"""
    return f"[{','.join(map(str, vector))}]"

def get_embedding_from_huggingface(text: str, api_token: str, max_retries: int = 3) -> List[float]:
    """Get embedding from Hugging Face API with retry logic"""
    API_URL = "https://api-inference.huggingface.co/models/BAAI/bge-small-en-v1.5"
    headers = {"Authorization": f"Bearer {api_token}"}
    
    for attempt in range(max_retries):
        try:
            response = requests.post(API_URL, headers=headers, json={"inputs": text})
            response.raise_for_status()
            
            result = response.json()
            
            # Handle different response formats
            if isinstance(result, list):
                # If it's a list, it's already the embedding
                return result
            elif isinstance(result, dict):
                # If it's a dict, it might be an error or a different format
                if 'error' in result:
                    print(f"API Error: {result['error']}")
                    if attempt < max_retries - 1:
                        print(f"Retrying... (attempt {attempt + 1}/{max_retries})")
                        continue
                elif 'embeddings' in result:
                    # Some models return embeddings in a dict
                    return result['embeddings']
                elif 'output' in result:
                    # Some models return output in a dict
                    return result['output']
            
            # If we get here, the response format is unexpected
            print(f"Unexpected API response format: {result}")
            if attempt < max_retries - 1:
                print(f"Retrying... (attempt {attempt + 1}/{max_retries})")
                continue
            
        except requests.exceptions.RequestException as e:
            print(f"API Error (attempt {attempt + 1}/{max_retries}): {str(e)}")
            if attempt < max_retries - 1:
                wait_time = 2 ** attempt
                print(f"Waiting {wait_time} seconds before retry...")
                time.sleep(wait_time)
                continue
            raise Exception(f"Failed after {max_retries} attempts: {str(e)}")
    
    raise Exception("Failed to get embedding after all retries")

def preprocess_query(query: str) -> Tuple[str, List[str]]:
    """Preprocess the search query and extract key terms"""
    # Convert to lowercase
    query = query.lower()
    
    # Remove common stop words
    stop_words = {'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by'}
    words = [word for word in query.split() if word not in stop_words]
    
    # Extract key terms (words with more than 3 characters)
    key_terms = [word for word in words if len(word) > 3]
    
    return ' '.join(words), key_terms

def calculate_keyword_score(text: str, key_terms: List[str]) -> float:
    """Calculate a keyword relevance score"""
    text = text.lower()
    score = 0.0
    
    for term in key_terms:
        # Exact match
        if term in text:
            score += 1.0
        # Partial match
        elif any(term in word for word in text.split()):
            score += 0.5
    
    return score

def search_all_tables(cur, query: str, api_token: str, limit_per_table: int = 5) -> Dict[str, List[Dict[str, Any]]]:
    """Search across all tables and return unified results"""
    # Preprocess query
    processed_query, key_terms = preprocess_query(query)
    
    # Get embedding for the query
    query_embedding = get_embedding_from_huggingface(processed_query, api_token)
    vector_str = format_vector_for_pgvector(query_embedding)
    
    # Define table configurations
    tables = [
        {
            'name': 'Department',
            'id_column': 'd.id',
            'name_column': 'd.name',
            'description_column': 'COALESCE(d."richDescription", d.description, \'\')',
            'additional_columns': ['d."phoneNumber"'],
            'from_clause': '"Department" d',
            'embedding_column': 'd.embedding'
        },
        {
            'name': 'Service',
            'id_column': 's.id',
            'name_column': 's.name',
            'description_column': 'COALESCE(s."richDescription", \'\')',
            'additional_columns': [],
            'from_clause': '"Service" s',
            'embedding_column': 's.embedding'
        },
        {
            'name': 'Location',
            'id_column': 'l.id',
            'name_column': None,
            'description_column': 'CONCAT(b.name, \', \', b.address, \', Floor \', COALESCE(l.floor::text, \'N/A\'), COALESCE(\', Suite \' || l.suite, \'\'), \', Building Phone: \', COALESCE(b."phoneNumber", \'N/A\'))',
            'additional_columns': ['l.floor', 'l.suite', 'b.name as building_name', 'b.address as building_address', 'b."phoneNumber" as building_phone', 'd.name as department_name'],
            'from_clause': '"Location" l LEFT JOIN "Building" b ON b.id = l."buildingId" LEFT JOIN "Department" d ON d.id = l."departmentId"',
            'embedding_column': 'l.embedding'
        },
        {
            'name': 'Building',
            'id_column': 'b.id',
            'name_column': 'b.name',
            'description_column': 'CONCAT(COALESCE(b.address, \'N/A\'), \', Phone: \', COALESCE(b."phoneNumber", \'N/A\'))',
            'additional_columns': ['b.address', 'b."phoneNumber"'],
            'from_clause': '"Building" b',
            'embedding_column': 'b.embedding'
        }
    ]
    
    all_results = defaultdict(list)
    
    for table_config in tables:
        table_name = table_config['name']
        id_column = table_config['id_column']
        name_column = table_config['name_column']
        description_column = table_config['description_column']
        additional_columns = table_config['additional_columns']
        from_clause = table_config['from_clause']
        embedding_column = table_config['embedding_column']
        
        try:
            # Build the SELECT clause
            select_columns = [f'{id_column} as id']
            if name_column:
                select_columns.append(f'{name_column} as name')
            select_columns.append(f'{description_column} as description')
            select_columns.extend(additional_columns)
            select_columns.append(f'1 - ({embedding_column} <=> %s::vector) as similarity')
            
            # Execute the search query
            cur.execute(f'''
                SELECT {', '.join(select_columns)}
                FROM {from_clause}
                WHERE {embedding_column} IS NOT NULL
                ORDER BY {embedding_column} <=> %s::vector
                LIMIT {limit_per_table}
            ''', (vector_str, vector_str))
            
            results = cur.fetchall()
            
            # Process and score results
            for result in results:
                result_dict = {
                    'id': result[0],
                    'type': table_name,
                    'similarity': result[-1]  # Last column is similarity
                }
                
                # Add name if available
                if name_column:
                    result_dict['name'] = result[1]
                
                # Add description
                result_dict['description'] = result[2]
                
                # Add additional columns
                for i, col in enumerate(additional_columns, 3):
                    try:
                        col_name = col.split(' as ')[-1] if ' as ' in col else col
                        result_dict[col_name] = result[i]
                    except (IndexError, TypeError):
                        result_dict[col_name] = 'N/A'
                
                # Calculate keyword score
                text_to_score = f"{result_dict.get('name', '')} {result_dict.get('description', '')}"
                keyword_score = calculate_keyword_score(text_to_score, key_terms)
                
                # Calculate final score (weighted combination)
                result_dict['score'] = (0.7 * result_dict['similarity']) + (0.3 * keyword_score)
                
                all_results[table_name].append(result_dict)
                
        except Exception as e:
            print(f"Warning: Error searching {table_name}: {str(e)}")
            continue
    
    return all_results

def format_search_results(results: Dict[str, List[Dict[str, Any]]], limit: int = 10) -> None:
    """Format and display search results"""
    # Flatten and sort all results by score
    all_results = []
    for table_results in results.values():
        all_results.extend(table_results)
    
    # Sort by score in descending order
    all_results.sort(key=lambda x: x['score'], reverse=True)
    
    # Take top results
    top_results = all_results[:limit]
    
    if not top_results:
        print("\nNo results found.")
        return
    
    print(f"\nTop {len(top_results)} results:")
    for i, result in enumerate(top_results, 1):
        print(f"\n{i}. [{result['type']}]")
        if 'name' in result and result['name']:
            print(f"   Name: {result['name']}")
        
        # Format description based on type
        if result['type'] == 'Location':
            print(f"   Location: {result['description']}")
            if result.get('department_name'):
                print(f"   Department: {result['department_name']}")
        elif result['type'] == 'Building':
            print(f"   Address: {result['description']}")
        else:
            print(f"   Description: {result['description']}")
        
        # Print additional information based on type
        if result['type'] == 'Location':
            if result.get('floor') not in [None, 'N/A']:
                print(f"   Floor: {result['floor']}")
            if result.get('suite') not in [None, 'N/A']:
                print(f"   Suite: {result['suite']}")
            if result.get('building_phone') not in [None, 'N/A']:
                print(f"   Building Phone: {result['building_phone']}")
        elif result['type'] == 'Building':
            if result.get('phoneNumber') not in [None, 'N/A']:
                print(f"   Phone: {result['phoneNumber']}")
        
        print(f"   Relevance Score: {result['score']:.4f}")

def interactive_search(cur):
    """Run interactive search session"""
    api_token = os.getenv("HUGGINGFACE_API_TOKEN")
    if not api_token:
        raise ValueError("HUGGINGFACE_API_TOKEN environment variable is not set")
    
    while True:
        query = input("\nEnter your search query (or 'exit' to quit): ").strip()
        if query.lower() == 'exit':
            break
        
        try:
            results = search_all_tables(cur, query, api_token)
            format_search_results(results)
        except Exception as e:
            print(f"Error during search: {e}")

def check_table_structure(cur, table_name: str):
    """Check if the table has the required structure for vector search"""
    # Check if the table exists
    cur.execute(f'''
        SELECT EXISTS (
            SELECT FROM information_schema.tables 
            WHERE table_schema = 'public'
            AND table_name = %s
        );
    ''', (table_name,))
    if not cur.fetchone()[0]:
        print(f"Error: Table '{table_name}' does not exist")
        return False
    
    # Check if the table has an embedding column
    cur.execute(f'''
        SELECT column_name, data_type 
        FROM information_schema.columns 
        WHERE table_name = %s;
    ''', (table_name,))
    columns = cur.fetchall()
    
    has_embedding = False
    print(f"\nTable '{table_name}' structure:")
    for col_name, col_type in columns:
        print(f"  - {col_name}: {col_type}")
        if col_name == 'embedding' and col_type == 'USER-DEFINED':
            has_embedding = True
    
    if not has_embedding:
        print(f"Error: Table '{table_name}' does not have an 'embedding' column of type vector")
        return False
    
    # Check if there are any embeddings in the table
    cur.execute(f'''
        SELECT COUNT(*) 
        FROM "{table_name}" 
        WHERE embedding IS NOT NULL;
    ''')
    count = cur.fetchone()[0]
    print(f"Found {count} rows with embeddings")
    
    return count > 0

def main():
    load_dotenv()
    POSTGRES_URL = os.getenv("POSTGRES_URL")
    HUGGINGFACE_API_TOKEN = os.getenv("HUGGINGFACE_API_TOKEN")
    
    if not POSTGRES_URL:
        raise ValueError("POSTGRES_URL environment variable is not set")
    if not HUGGINGFACE_API_TOKEN:
        raise ValueError("HUGGINGFACE_API_TOKEN environment variable is not set")
    
    try:
        conn = psycopg2.connect(clean_postgres_url(POSTGRES_URL))
        cur = conn.cursor()
        
        # Check table structures first
        tables = ["Department", "Service", "Location", "Building"]
        for table in tables:
            if not check_table_structure(cur, table):
                print(f"Skipping {table} due to structure issues")
                continue
        
        print("\nStarting interactive search session...")
        interactive_search(cur)
        
    except Exception as e:
        print(f"Error: {e}")
    finally:
        if 'cur' in locals():
            cur.close()
        if 'conn' in locals():
            conn.close()

if __name__ == "__main__":
    main() 