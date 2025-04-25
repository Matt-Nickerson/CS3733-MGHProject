import { z } from 'zod';
import type { Prisma } from '../../../.prisma/client';

/////////////////////////////////////////
// HELPER FUNCTIONS
/////////////////////////////////////////


/////////////////////////////////////////
// ENUMS
/////////////////////////////////////////

export const TransactionIsolationLevelSchema = z.enum(['ReadUncommitted','ReadCommitted','RepeatableRead','Serializable']);

export const UserScalarFieldEnumSchema = z.enum(['username','password','email']);

export const EmployeeScalarFieldEnumSchema = z.enum(['id','name','employeeType','canService','language']);

export const ServiceRequestScalarFieldEnumSchema = z.enum(['id','type','dateCreated','dateUpdated','status','description','assignedEmployeeID','fromEmployee','priority']);

export const AudioVisualScalarFieldEnumSchema = z.enum(['id','location','deadline','audiovisualType']);

export const ExternalTransportationScalarFieldEnumSchema = z.enum(['id','fromWhere','toWhere','transportType','patientName','pickupTime']);

export const EquipmentDeliveryScalarFieldEnumSchema = z.enum(['id','deadline','equipments','toWhere']);

export const LanguageScalarFieldEnumSchema = z.enum(['id','location','language','startTime','endTime']);

export const SecurityScalarFieldEnumSchema = z.enum(['id','location']);

export const EdgeScalarFieldEnumSchema = z.enum(['id','fromNodeId','toNodeId']);

export const NodeScalarFieldEnumSchema = z.enum(['id','type','description','lat','long']);

export const LocationScalarFieldEnumSchema = z.enum(['id','floor','suite','buildingId','departmentId','nodeID']);

export const DepartmentScalarFieldEnumSchema = z.enum(['id','name','description','phoneNumber']);

export const ServiceScalarFieldEnumSchema = z.enum(['id','name']);

export const DepartmentServicesScalarFieldEnumSchema = z.enum(['departmentID','serviceID']);

export const BuildingScalarFieldEnumSchema = z.enum(['id','name','address','phoneNumber']);

export const SortOrderSchema = z.enum(['asc','desc']);

export const QueryModeSchema = z.enum(['default','insensitive']);

export const NullsOrderSchema = z.enum(['first','last']);

export const StatusSchema = z.enum(['NOTASSIGNED','ASSIGNED','INPROGRESS','COMPLETED']);

export type StatusType = `${z.infer<typeof StatusSchema>}`

export const RequestTypeSchema = z.enum(['AUDIOVISUAL','EXTERNALTRANSPORTATION','EQUIPMENTDELIVERY','LANGUAGE','SECURITY']);

export type RequestTypeType = `${z.infer<typeof RequestTypeSchema>}`

export const PrioritySchema = z.enum(['Low','Medium','High','Emergency']);

export type PriorityType = `${z.infer<typeof PrioritySchema>}`

export const nodeTypeSchema = z.enum(['Entrance','Intermediary','Staircase','Elevator','Location','Help_Desk']);

export type nodeTypeType = `${z.infer<typeof nodeTypeSchema>}`

/////////////////////////////////////////
// MODELS
/////////////////////////////////////////

/////////////////////////////////////////
// USER SCHEMA
/////////////////////////////////////////

export const UserSchema = z.object({
  username: z.string(),
  password: z.string(),
  email: z.string(),
})

export type User = z.infer<typeof UserSchema>

/////////////////////////////////////////
// EMPLOYEE SCHEMA
/////////////////////////////////////////

export const EmployeeSchema = z.object({
  canService: RequestTypeSchema.array(),
  id: z.number().int(),
  name: z.string(),
  employeeType: z.string(),
  language: z.string().array(),
})

export type Employee = z.infer<typeof EmployeeSchema>

/////////////////////////////////////////
// SERVICE REQUEST SCHEMA
/////////////////////////////////////////

export const ServiceRequestSchema = z.object({
  type: RequestTypeSchema,
  status: StatusSchema,
  priority: PrioritySchema,
  id: z.number().int(),
  dateCreated: z.coerce.date(),
  dateUpdated: z.coerce.date().nullable(),
  description: z.string(),
  assignedEmployeeID: z.number().int().nullable(),
  fromEmployee: z.string(),
})

export type ServiceRequest = z.infer<typeof ServiceRequestSchema>

/////////////////////////////////////////
// AUDIO VISUAL SCHEMA
/////////////////////////////////////////

export const AudioVisualSchema = z.object({
  id: z.number().int(),
  location: z.string(),
  deadline: z.coerce.date(),
  audiovisualType: z.string(),
})

export type AudioVisual = z.infer<typeof AudioVisualSchema>

/////////////////////////////////////////
// EXTERNAL TRANSPORTATION SCHEMA
/////////////////////////////////////////

export const ExternalTransportationSchema = z.object({
  id: z.number().int(),
  fromWhere: z.string(),
  toWhere: z.string(),
  transportType: z.string(),
  patientName: z.string(),
  pickupTime: z.coerce.date(),
})

export type ExternalTransportation = z.infer<typeof ExternalTransportationSchema>

/////////////////////////////////////////
// EQUIPMENT DELIVERY SCHEMA
/////////////////////////////////////////

export const EquipmentDeliverySchema = z.object({
  id: z.number().int(),
  deadline: z.coerce.date(),
  equipments: z.string().array(),
  toWhere: z.string(),
})

export type EquipmentDelivery = z.infer<typeof EquipmentDeliverySchema>

/////////////////////////////////////////
// LANGUAGE SCHEMA
/////////////////////////////////////////

export const LanguageSchema = z.object({
  id: z.number().int(),
  location: z.string(),
  language: z.string(),
  startTime: z.coerce.date(),
  endTime: z.coerce.date(),
})

export type Language = z.infer<typeof LanguageSchema>

/////////////////////////////////////////
// SECURITY SCHEMA
/////////////////////////////////////////

export const SecuritySchema = z.object({
  id: z.number().int(),
  location: z.string(),
})

export type Security = z.infer<typeof SecuritySchema>

/////////////////////////////////////////
// EDGE SCHEMA
/////////////////////////////////////////

export const EdgeSchema = z.object({
  id: z.number().int(),
  fromNodeId: z.number().int(),
  toNodeId: z.number().int(),
})

export type Edge = z.infer<typeof EdgeSchema>

/////////////////////////////////////////
// NODE SCHEMA
/////////////////////////////////////////

export const NodeSchema = z.object({
  type: nodeTypeSchema,
  id: z.number().int(),
  description: z.string(),
  lat: z.number(),
  long: z.number(),
})

export type Node = z.infer<typeof NodeSchema>

/////////////////////////////////////////
// LOCATION SCHEMA
/////////////////////////////////////////

export const LocationSchema = z.object({
  id: z.number().int(),
  floor: z.number().int(),
  suite: z.string().nullable(),
  buildingId: z.number().int(),
  departmentId: z.number().int().nullable(),
  nodeID: z.number().int().nullable(),
})

export type Location = z.infer<typeof LocationSchema>

/////////////////////////////////////////
// DEPARTMENT SCHEMA
/////////////////////////////////////////

export const DepartmentSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string().nullable(),
  phoneNumber: z.string(),
})

export type Department = z.infer<typeof DepartmentSchema>

/////////////////////////////////////////
// SERVICE SCHEMA
/////////////////////////////////////////

export const ServiceSchema = z.object({
  id: z.number().int(),
  name: z.string(),
})

export type Service = z.infer<typeof ServiceSchema>

/////////////////////////////////////////
// DEPARTMENT SERVICES SCHEMA
/////////////////////////////////////////

export const DepartmentServicesSchema = z.object({
  departmentID: z.number().int(),
  serviceID: z.number().int(),
})

export type DepartmentServices = z.infer<typeof DepartmentServicesSchema>

/////////////////////////////////////////
// BUILDING SCHEMA
/////////////////////////////////////////

export const BuildingSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  address: z.string(),
  phoneNumber: z.string(),
})

export type Building = z.infer<typeof BuildingSchema>
