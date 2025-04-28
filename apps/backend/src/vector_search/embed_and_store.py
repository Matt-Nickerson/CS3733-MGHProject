import psycopg2
import os
import numpy as np
from dotenv import load_dotenv
import re
from urllib.parse import urlparse, parse_qs
from sentence_transformers import SentenceTransformer
from tqdm import tqdm
import argparse
import time

# Load environment variables from .env file
load_dotenv()

# Get Postgres connection string from environment variable
POSTGRES_URL = os.getenv("POSTGRES_URL")

if not POSTGRES_URL:
    raise ValueError("POSTGRES_URL environment variable is not set. Please check your .env file.")

# Batch size for processing
BATCH_SIZE = 32

def clean_postgres_url(url):
    """
    Clean the Postgres URL to make it compatible with psycopg2.
    Removes query parameters that psycopg2 doesn't support like 'schema'.
    """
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

def verify_pgvector_setup(cur):
    """Verify that pgvector extension is properly set up"""
    try:
        # Check if pgvector extension exists
        cur.execute("SELECT extname FROM pg_extension WHERE extname = 'vector'")
        if not cur.fetchone():
            print("WARNING: pgvector extension not found in database!")
            print("Please ensure pgvector is installed and enabled.")
            return False
        
        # Test vector operations with proper formatting
        try:
            test_vector = np.random.rand(384)
            vector_str = format_vector_for_pgvector(test_vector)
            cur.execute("SELECT %s::vector", (vector_str,))
            print("pgvector is correctly installed and functioning!")
            return True
        except Exception as e:
            print(f"Error testing vector operations: {e}")
            print("pgvector may not be properly set up.")
            return False
    except Exception as e:
        print(f"Error verifying pgvector setup: {e}")
        return False

def fetch_departments(cur):
    try:
        cur.execute("""
            SELECT
                d.id,
                d.name,
                COALESCE(d."richDescription", d.description, '') AS description,
                d."phoneNumber",
                COALESCE(STRING_AGG(s.name, ', '), '') AS services,
                COALESCE(STRING_AGG(
                    b.name || ', ' || b.address || ', Floor ' || l.floor || COALESCE(', Suite ' || l.suite, '') || ', Building Phone: ' || b."phoneNumber",
                    ' | '
                ), '') AS locations
            FROM "Department" d
            LEFT JOIN "DepartmentServices" ds ON ds."departmentID" = d.id
            LEFT JOIN "Service" s ON s.id = ds."serviceID"
            LEFT JOIN "Location" l ON l."departmentId" = d.id
            LEFT JOIN "Building" b ON b.id = l."buildingId"
            WHERE d.embedding IS NULL
            GROUP BY d.id
        """)
        return cur.fetchall()
    except Exception as e:
        print(f"Error fetching departments: {e}")
        return []

def fetch_services(cur):
    try:
        cur.execute("""
            SELECT
                id,
                name,
                COALESCE("richDescription", '') AS description
            FROM "Service"
            WHERE embedding IS NULL
        """)
        return cur.fetchall()
    except Exception as e:
        print(f"Error fetching services: {e}")
        return []

def fetch_locations(cur):
    try:
        cur.execute("""
            SELECT
                l.id,
                l.floor,
                l.suite,
                b.name AS building_name,
                b.address AS building_address,
                b."phoneNumber" AS building_phone,
                d.name AS department_name
            FROM "Location" l
            LEFT JOIN "Building" b ON b.id = l."buildingId"
            LEFT JOIN "Department" d ON d.id = l."departmentId"
            WHERE l.embedding IS NULL
        """)
        return cur.fetchall()
    except Exception as e:
        print(f"Error fetching locations: {e}")
        return []

def fetch_buildings(cur):
    try:
        cur.execute("""
            SELECT
                b.id,
                b.name,
                b.address,
                b."phoneNumber",
                COALESCE(STRING_AGG(d.name, ', '), '') AS departments
            FROM "Building" b
            LEFT JOIN "Location" l ON l."buildingId" = b.id
            LEFT JOIN "Department" d ON d.id = l."departmentId"
            WHERE b.embedding IS NULL
            GROUP BY b.id
        """)
        return cur.fetchall()
    except Exception as e:
        print(f"Error fetching buildings: {e}")
        return []

def build_department_embedding_string(row):
    id, name, description, phone, services, locations = row
    # If description is empty, use name as fallback
    if not description.strip():
        description = name
    return f"{name}. {description}. Phone: {phone}. Services: {services}. Locations: {locations}"

def build_service_embedding_string(row):
    id, name, description = row
    # If description is empty, use name as fallback
    if not description.strip():
        description = name
    return f"{name}. {description}"

def build_location_embedding_string(row):
    id, floor, suite, building_name, building_address, building_phone, department_name = row
    suite_str = f", Suite {suite}" if suite else ""
    return f"{building_name}, {building_address}, Floor {floor}{suite_str}, Building Phone: {building_phone}. Department: {department_name}"

def build_building_embedding_string(row):
    id, name, address, phone, departments = row
    return f"{name}, {address}, Phone: {phone}. Departments: {departments}"

def clear_embeddings(cur, table_name: str):
    """Clear all embeddings from a table"""
    try:
        print(f"\nClearing embeddings from {table_name} table...")
        cur.execute(f'UPDATE "{table_name}" SET embedding = NULL')
        print(f"Successfully cleared embeddings from {table_name}")
    except Exception as e:
        print(f"Error clearing embeddings from {table_name}: {e}")

def check_table_counts(cur, table_name: str):
    """Check total records and records with embeddings in a table"""
    try:
        # Get total count
        cur.execute(f'SELECT COUNT(*) FROM "{table_name}"')
        total = cur.fetchone()[0]
        
        # Get count with embeddings
        cur.execute(f'SELECT COUNT(*) FROM "{table_name}" WHERE embedding IS NOT NULL')
        with_embeddings = cur.fetchone()[0]
        
        print(f"\n{table_name} table:")
        print(f"Total records: {total}")
        print(f"Records with embeddings: {with_embeddings}")
        print(f"Records without embeddings: {total - with_embeddings}")
        
        return total, with_embeddings
    except Exception as e:
        print(f"Error checking {table_name} counts: {e}")
        return 0, 0

def process_entities(cur, model, fetch_func, build_func, table_name):
    rows = fetch_func(cur)
    if not rows:
        print(f"No {table_name} records to embed.")
        return

    print(f"Processing {len(rows)} {table_name} records...")
    success_count = 0
    error_count = 0
    
    try:
        for i in tqdm(range(0, len(rows), BATCH_SIZE)):
            batch = rows[i:i + BATCH_SIZE]
            embedding_strings = [build_func(row) for row in batch]
            
            # Skip empty strings
            valid_indices = [idx for idx, s in enumerate(embedding_strings) if s.strip()]
            if not valid_indices:
                print(f"Skipping batch - no valid embedding strings")
                continue
                
            valid_batch = [batch[idx] for idx in valid_indices]
            valid_strings = [embedding_strings[idx] for idx in valid_indices]
            
            # Generate embeddings using local model
            try:
                embeddings = model.encode(valid_strings, show_progress_bar=False)
                
                # Store each embedding
                for (row, embedding) in zip(valid_batch, embeddings):
                    try:
                        # Format vector for pgvector
                        vector_str = format_vector_for_pgvector(embedding)
                        cur.execute(f'UPDATE "{table_name}" SET embedding = %s::vector WHERE id = %s', (vector_str, row[0]))
                        success_count += 1
                    except Exception as e:
                        print(f"Error storing embedding for {table_name} id={row[0]}: {e}")
                        error_count += 1
                        
            except Exception as e:
                print(f"Error processing batch: {e}")
                error_count += len(valid_batch)
    except Exception as e:
        print(f"Error processing {table_name}: {e}")
        error_count += len(rows)
    
    print(f"\n{table_name} processing summary:")
    print(f"Successfully processed: {success_count}")
    print(f"Failed to process: {error_count}")
    
    if success_count == 0:
        print("WARNING: No records were successfully processed!")

def main():
    # Parse command line arguments
    parser = argparse.ArgumentParser(description='Generate and store embeddings for database records')
    parser.add_argument('--force', action='store_true', help='Force regeneration of all embeddings by clearing existing ones')
    args = parser.parse_args()

    try:
        # Use the cleaned URL for psycopg2
        print("Connecting to database...")
        conn = psycopg2.connect(clean_postgres_url(POSTGRES_URL))
        cur = conn.cursor()
        print("Connected successfully!")

        # Verify pgvector setup
        if not verify_pgvector_setup(cur):
            print("WARNING: Continuing anyway, but embeddings may not be stored correctly.")
        
        # Check counts for each table
        tables = ["Department", "Service", "Location", "Building"]
        for table in tables:
            check_table_counts(cur, table)
        
        # Clear embeddings if force flag is set
        if args.force:
            print("\nForce flag set - clearing all existing embeddings...")
            for table in tables:
                clear_embeddings(cur, table)
            conn.commit()
            print("All embeddings cleared successfully!")
        
        # Load the embedding model
        print("\nLoading embedding model...")
        model = SentenceTransformer('BAAI/bge-small-en-v1.5', device='cuda')
        print(f"Model loaded on {model.device}")
        
        # Process each entity
        process_entities(cur, model, fetch_departments, build_department_embedding_string, "Department")
        process_entities(cur, model, fetch_services, build_service_embedding_string, "Service")
        process_entities(cur, model, fetch_locations, build_location_embedding_string, "Location")
        process_entities(cur, model, fetch_buildings, build_building_embedding_string, "Building")

        conn.commit()
        print("\nEmbeddings generation completed!")
        
        # Show final counts
        print("\nFinal counts after processing:")
        for table in tables:
            check_table_counts(cur, table)

    except Exception as e:
        print(f"Error: {e}")
        if 'conn' in locals() and conn:
            conn.rollback()
    finally:
        if 'cur' in locals() and cur:
            cur.close()
        if 'conn' in locals() and conn:
            conn.close()

if __name__ == "__main__":
    main()