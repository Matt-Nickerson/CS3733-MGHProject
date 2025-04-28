import { PrismaClient } from './.prisma/client';
import { readFile } from 'fs/promises';
import { join } from 'path';

const prisma = new PrismaClient();

interface CleanedDepartment {
    name: string;
    richDescription?: string;
}

interface CleanedService {
    name: string;
    richDescription?: string;
}

async function loadCleanedData(): Promise<{
    departments: CleanedDepartment[];
    services: CleanedService[];
}> {
    try {
        const cleanedDataPath = 'C:/Users/madha/SoftwareEngineering/team-g/apps/backend/src/vector_search/cleaned_data';

        const [departmentsData, servicesData] = await Promise.all([
            readFile(join(cleanedDataPath, 'cleaned_departments.json'), 'utf-8'),
            readFile(join(cleanedDataPath, 'cleaned_services.json'), 'utf-8')
        ]);

        return {
            departments: JSON.parse(departmentsData),
            services: JSON.parse(servicesData)
        };
    } catch (error) {
        console.error('Error loading cleaned data:', error);
        throw error;
    }
}

// Helper function to find the best match for a department name
function findBestMatch(target: string, candidates: string[]): string | null {
    const normalizedTarget = target.toLowerCase().trim();
    const normalizedCandidates = candidates.map(c => c.toLowerCase().trim());
    
    // First try exact match
    const exactMatch = normalizedCandidates.find(c => c === normalizedTarget);
    if (exactMatch) {
        return candidates[normalizedCandidates.indexOf(exactMatch)];
    }
    
    // Then try contains match
    const containsMatch = normalizedCandidates.find(c => 
        c.includes(normalizedTarget) || normalizedTarget.includes(c)
    );
    if (containsMatch) {
        return candidates[normalizedCandidates.indexOf(containsMatch)];
    }
    
    return null;
}

export async function importCleanedData() {
    try {
        console.log('Starting import of cleaned data...');

        // Load cleaned data
        const { departments, services } = await loadCleanedData();

        // Get all existing departments and services
        const existingDepartments = await prisma.department.findMany();
        const existingServices = await prisma.service.findMany();

        // Track matched and unmatched departments
        const matchedDepartments = new Set<string>();
        const unmatchedDepartments = new Set<string>();
        const unmatchedDatabaseDepartments = new Set<string>();

        // Update departments with rich descriptions
        console.log('Updating departments with rich descriptions...');
        for (const dept of departments) {
            const bestMatch = findBestMatch(dept.name, existingDepartments.map(d => d.name));
            
            if (bestMatch) {
                const existingDept = existingDepartments.find(d => d.name === bestMatch);
                if (existingDept) {
                    await prisma.department.update({
                        where: { id: existingDept.id },
                        data: { richDescription: dept.richDescription }
                    });
                    matchedDepartments.add(existingDept.name);
                }
            } else {
                unmatchedDepartments.add(dept.name);
            }
        }

        // Find departments in database that weren't matched
        for (const dbDept of existingDepartments) {
            if (!matchedDepartments.has(dbDept.name)) {
                unmatchedDatabaseDepartments.add(dbDept.name);
            }
        }

        // Track matched and unmatched services
        const matchedServices = new Set<string>();
        const unmatchedServices = new Set<string>();
        const unmatchedDatabaseServices = new Set<string>();

        // Update services with rich descriptions
        console.log('Updating services with rich descriptions...');
        for (const service of services) {
            const bestMatch = findBestMatch(service.name, existingServices.map(s => s.name));
            
            if (bestMatch) {
                const existingService = existingServices.find(s => s.name === bestMatch);
                if (existingService) {
                    await prisma.service.update({
                        where: { id: existingService.id },
                        data: { richDescription: service.richDescription }
                    });
                    matchedServices.add(existingService.name);
                }
            } else {
                unmatchedServices.add(service.name);
            }
        }

        // Find services in database that weren't matched
        for (const dbService of existingServices) {
            if (!matchedServices.has(dbService.name)) {
                unmatchedDatabaseServices.add(dbService.name);
            }
        }

        // Report results
        console.log('\nImport Results:');
        console.log('\nDepartments:');
        console.log(`Total departments in database: ${existingDepartments.length}`);
        console.log(`Matched departments: ${matchedDepartments.size}`);
        console.log(`Unmatched departments in cleaned data: ${unmatchedDepartments.size}`);
        console.log(`Unmatched departments in database: ${unmatchedDatabaseDepartments.size}`);
        
        if (unmatchedDepartments.size > 0) {
            console.log('\nUnmatched departments in cleaned data:');
            unmatchedDepartments.forEach(dept => console.log(`- ${dept}`));
        }

        if (unmatchedDatabaseDepartments.size > 0) {
            console.log('\nUnmatched departments in database:');
            unmatchedDatabaseDepartments.forEach(dept => console.log(`- ${dept}`));
        }

        console.log('\nServices:');
        console.log(`Total services in database: ${existingServices.length}`);
        console.log(`Matched services: ${matchedServices.size}`);
        console.log(`Unmatched services in cleaned data: ${unmatchedServices.size}`);
        console.log(`Unmatched services in database: ${unmatchedDatabaseServices.size}`);
        
        if (unmatchedServices.size > 0) {
            console.log('\nUnmatched services in cleaned data:');
            unmatchedServices.forEach(service => console.log(`- ${service}`));
        }

        if (unmatchedDatabaseServices.size > 0) {
            console.log('\nUnmatched services in database:');
            unmatchedDatabaseServices.forEach(service => console.log(`- ${service}`));
        }

        console.log('\nImport of cleaned data completed successfully!');
    } catch (error) {
        console.error('Error during import:', error);
        throw error;
    }
}

// Run only if executed directly
if (require.main === module) {
    importCleanedData()
        .catch((e) => {
            console.error('Import failed:', e);
            process.exit(1);
        })
        .finally(async () => {
            await prisma.$disconnect();
            process.exit(0); // Explicitly exit after completion
        });
} 