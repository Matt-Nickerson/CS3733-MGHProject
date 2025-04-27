import json
import os
import re
from typing import List, Optional, Set, Dict, Any
from dataclasses import dataclass
from pathlib import Path

# Common boilerplate text to remove
BOILERPLATE_TEXTS = [
    'Header Skipped.',
    'Stay Informed.',
    'For over a century, a leader in patient care, medical education and research, with expertise in virtually every specialty of medicine and surgery.',
    'Connect with us.',
    'Learn more about costs and billing for your healthcare services.',
    'Visit our online health library to learn more about respiratory diseases.',
    'Visit the Kessler Health Education Library in the Bretholtz Center for Patients and Families to access computers and knowledgeable staff.',
    'Access a complete directory of patient and family services',
    'Go to our online health library to learn more about respiratory diseases.',
    'Find a full listing of all primary care providers in the Mass General Brigham system on Mass General Brigham\'s Find-A-Doctor tool.',
    'Existing patients can learn more about Brigham and Women\'s Virtual Care services available at your practice location.',
    'Looking for other locations? Find more urgent care services from Mass General Brigham.',
    'For more billing information, go to Urgent Care Billing at Brigham and Women\'s Hospital.',
]

@dataclass
class CleanedDepartment:
    name: str
    description: Optional[str] = None
    phoneNumber: Optional[str] = None
    richDescription: Optional[str] = None
    missionStatement: Optional[str] = None
    servicesOffered: Optional[List[str]] = None
    researchAreas: Optional[str] = None
    specialties: Optional[List[str]] = None

@dataclass
class CleanedService:
    name: str
    richDescription: Optional[str] = None
    treatmentTypes: Optional[List[str]] = None
    conditions: Optional[List[str]] = None

def extract_phone_number(text: str) -> Optional[str]:
    phone_regex = r'\(?([0-9]{3})\)?[-. ]?([0-9]{3})[-. ]?([0-9]{4})'
    matches = re.findall(phone_regex, text)
    if not matches:
        return None
    
    # Format phone number consistently
    phone = ''.join(matches[0])
    return f"{phone[:3]}-{phone[3:6]}-{phone[6:]}"

def extract_mission_statement(paragraphs: List[str]) -> Optional[str]:
    mission_indicators = ['mission', 'dedicated to', 'committed to', 'strive to', 'aim to']
    
    for paragraph in paragraphs:
        lower_paragraph = paragraph.lower()
        if any(indicator in lower_paragraph for indicator in mission_indicators):
            return paragraph
    return None

def extract_research_areas(paragraphs: List[str]) -> Optional[str]:
    research_indicators = ['research', 'study', 'investigation', 'clinical trial']
    
    for paragraph in paragraphs:
        lower_paragraph = paragraph.lower()
        if any(indicator in lower_paragraph for indicator in research_indicators):
            return paragraph
    return None

def extract_specialties(text: str) -> List[str]:
    specialties_indicators = [
        'specialize in', 'specializing in', 'specialty', 'expertise in',
        'specialized in', 'focus on', 'specialized care for'
    ]
    
    specialties: Set[str] = set()
    
    sentences = re.split(r'[.!?]+', text)
    for sentence in sentences:
        lower_sentence = sentence.lower()
        if any(indicator in lower_sentence for indicator in specialties_indicators):
            for indicator in specialties_indicators:
                if indicator in lower_sentence:
                    parts = re.split(indicator, sentence, flags=re.IGNORECASE)
                    if len(parts) > 1:
                        after_indicator = parts[1]
                        specialties_list = [
                            s.strip() for s in re.split(r'[,;]|and', after_indicator)
                            if len(s.strip()) > 3
                        ]
                        specialties.update(specialties_list)
    
    return list(specialties)

def extract_treatment_types(text: str) -> List[str]:
    treatment_indicators = [
        'treatment', 'therapy', 'procedure', 'service',
        'care for', 'management of', 'approach to'
    ]
    
    treatments: Set[str] = set()
    
    sentences = re.split(r'[.!?]+', text)
    for sentence in sentences:
        lower_sentence = sentence.lower()
        if any(indicator in lower_sentence for indicator in treatment_indicators):
            for indicator in treatment_indicators:
                if indicator in lower_sentence:
                    parts = re.split(indicator, sentence, flags=re.IGNORECASE)
                    for part in parts:
                        treatments_list = [
                            s.strip() for s in re.split(r'[,;]|and', part)
                            if len(s.strip()) > 3
                        ]
                        treatments.update(treatments_list)
    
    return list(treatments)

def extract_conditions(text: str) -> List[str]:
    condition_indicators = [
        'condition', 'disease', 'disorder', 'syndrome',
        'treating', 'treats', 'diagnosis of', 'patients with'
    ]
    
    conditions: Set[str] = set()
    
    sentences = re.split(r'[.!?]+', text)
    for sentence in sentences:
        lower_sentence = sentence.lower()
        if any(indicator in lower_sentence for indicator in condition_indicators):
            for indicator in condition_indicators:
                if indicator in lower_sentence:
                    parts = re.split(indicator, sentence, flags=re.IGNORECASE)
                    for part in parts:
                        conditions_list = [
                            s.strip() for s in re.split(r'[,;]|and', part)
                            if len(s.strip()) > 3
                        ]
                        conditions.update(conditions_list)
    
    return list(conditions)

def extract_services_offered(text: str) -> List[str]:
    service_indicators = [
        'offer', 'provide', 'service', 'available',
        'specialize in', 'expertise in', 'including'
    ]
    
    services: Set[str] = set()
    
    sentences = re.split(r'[.!?]+', text)
    for sentence in sentences:
        lower_sentence = sentence.lower()
        if any(indicator in lower_sentence for indicator in service_indicators):
            for indicator in service_indicators:
                if indicator in lower_sentence:
                    parts = re.split(indicator, sentence, flags=re.IGNORECASE)
                    for part in parts:
                        services_list = [
                            s.strip() for s in re.split(r'[,;]|and', part)
                            if len(s.strip()) > 3
                        ]
                        services.update(services_list)
    
    return list(services)

def clean_text(text: str) -> str:
    # Remove boilerplate text
    cleaned = text
    for boilerplate in BOILERPLATE_TEXTS:
        cleaned = cleaned.replace(boilerplate, '')

    # Remove extra whitespace and newlines
    cleaned = ' '.join(cleaned.split())
    
    # Remove empty paragraphs
    cleaned = '\n'.join(line for line in cleaned.split('\n') if line.strip())
    
    return cleaned

def load_and_clean_departments(input_path: str) -> List[CleanedDepartment]:
    try:
        with open(input_path, 'r', encoding='utf-8') as f:
            json_data = json.load(f)
        
        cleaned_departments = []
        for dept in json_data:
            cleaned_paragraphs = [
                clean_text(p) for p in dept['paragraphs']
                if clean_text(p)
            ]
            
            rich_description = '\n\n'.join(cleaned_paragraphs)
            
            cleaned_departments.append(CleanedDepartment(
                name=dept['name'],
                richDescription=rich_description,
                phoneNumber=extract_phone_number(rich_description),
                missionStatement=extract_mission_statement(cleaned_paragraphs),
                servicesOffered=extract_services_offered(rich_description),
                researchAreas=extract_research_areas(cleaned_paragraphs),
                specialties=extract_specialties(rich_description)
            ))
        
        return cleaned_departments
    except Exception as e:
        print(f'Error loading and cleaning departments: {e}')
        raise

def load_and_clean_services(input_path: str) -> List[CleanedService]:
    try:
        with open(input_path, 'r', encoding='utf-8') as f:
            json_data = json.load(f)
        
        cleaned_services = []
        for service in json_data:
            cleaned_paragraphs = [
                clean_text(p) for p in service['paragraphs']
                if clean_text(p)
            ]
            
            rich_description = '\n\n'.join(cleaned_paragraphs)
            
            cleaned_services.append(CleanedService(
                name=service['name'],
                richDescription=rich_description,
                treatmentTypes=extract_treatment_types(rich_description),
                conditions=extract_conditions(rich_description)
            ))
        
        return cleaned_services
    except Exception as e:
        print(f'Error loading and cleaning services: {e}')
        raise

def save_cleaned_data(data: List[Any], output_path: str) -> None:
    try:
        # Create output directory if it doesn't exist
        output_dir = os.path.dirname(output_path)
        os.makedirs(output_dir, exist_ok=True)
        
        # Convert dataclasses to dictionaries
        data_dict = [vars(item) for item in data]
        
        # Save cleaned data with pretty formatting
        with open(output_path, 'w', encoding='utf-8') as f:
            json.dump(data_dict, f, indent=2, ensure_ascii=False)
        print(f'Cleaned data saved to {output_path}')
    except Exception as e:
        print(f'Error saving cleaned data: {e}')
        raise

def main():
    try:
        script_dir = Path(__file__).parent
        input_dir = script_dir / '..' / 'scraper' / 'scraped_content'
        output_dir = script_dir / 'cleaned_data'
        
        # Clean departments data
        departments = load_and_clean_departments(
            input_dir / 'departments_20250427_001425.json'
        )
        save_cleaned_data(
            departments,
            output_dir / 'cleaned_departments.json'
        )
        
        # Clean services data
        services = load_and_clean_services(
            input_dir / 'services_20250427_001446.json'
        )
        save_cleaned_data(
            services,
            output_dir / 'cleaned_services.json'
        )
        
        print('Data cleaning completed successfully!')
    except Exception as e:
        print(f'Error during data cleaning: {e}')
        exit(1)

if __name__ == '__main__':
    main() 