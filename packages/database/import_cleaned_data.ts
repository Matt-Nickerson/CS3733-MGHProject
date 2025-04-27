import { PrismaClient } from '@prisma/client';
import fs from 'fs/promises';
import path from 'path';

const prisma = new PrismaClient();

interface CleanedDepartment {
    name: string;
    description?: string;
    phoneNumber?: string;
    richDescription?: string;
    missionStatement?: string;
    servicesOffered?: string[];
    researchAreas?: string;
    specialties?: string[];
}

interface CleanedService {
    name: string;
    richDescription?: string;
    treatmentTypes?: string[];
    conditions?: string[];
}

async function loadCleanedData(): Promise<{
    departments: CleanedDepartment[];
    services: CleanedService[];
}> {
    try {
        const cleanedDataPath = path.join(
            __dirname,
            '..',
            '..',
            'apps',
            'backend',
            'src',
            'vector_search',
            'cleaned_data'
        );

        const [departmentsData, servicesData] = await Promise.all([
            fs.readFile(path.join(cleanedDataPath, 'cleaned_departments.json'), 'utf-8'),
            fs.readFile(path.join(cleanedDataPath, 'cleaned_services.json'), 'utf-8')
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

async function importCleanedData() {
    try {
        console.log('Starting import of cleaned data...');

        // Load cleaned data
        const { departments, services } = await loadCleanedData();

        // Import services first (since departments reference them)
        console.log('Importing services...');
        const importedServices = await Promise.all(
            services.map(async (service) => {
                return prisma.service.create({
                    data: {
                        name: service.name,
                        richDescription: service.richDescription,
                        treatmentTypes: service.treatmentTypes || [],
                        conditions: service.conditions || []
                    }
                });
            })
        );
        console.log(`Imported ${importedServices.length} services`);

        // Import departments
        console.log('Importing departments...');
        const importedDepartments = await Promise.all(
            departments.map(async (dept) => {
                return prisma.department.create({
                    data: {
                        name: dept.name,
                        description: dept.description,
                        phoneNumber: dept.phoneNumber || '',
                        richDescription: dept.richDescription,
                        missionStatement: dept.missionStatement,
                        servicesOffered: dept.servicesOffered || [],
                        researchAreas: dept.researchAreas,
                        specialties: dept.specialties || []
                    }
                });
            })
        );
        console.log(`Imported ${importedDepartments.length} departments`);

        // Create department-service relationships
        console.log('Creating department-service relationships...');
        const departmentServices = [];
        
        for (const dept of departments) {
            if (!dept.servicesOffered) continue;
            
            const department = importedDepartments.find(d => d.name === dept.name);
            if (!department) continue;

            for (const serviceName of dept.servicesOffered) {
                const service = importedServices.find(s => s.name === serviceName);
                if (service) {
                    departmentServices.push({
                        departmentID: department.id,
                        serviceID: service.id
                    });
                }
            }
        }

        if (departmentServices.length > 0) {
            await prisma.departmentServices.createMany({
                data: departmentServices,
                skipDuplicates: true
            });
            console.log(`Created ${departmentServices.length} department-service relationships`);
        }

        console.log('Import of cleaned data completed successfully!');
    } catch (error) {
        console.error('Error during import:', error);
        throw error;
    }
}

// Run the import
importCleanedData()
    .catch((e) => {
        console.error('Import failed:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    }); 