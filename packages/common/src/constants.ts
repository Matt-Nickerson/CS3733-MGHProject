import {LngLatLike} from "mapbox-gl";

export const API_ROUTES = {
    HEALTHCHECK: '/api/healthcheck',
    SCORE: '/api/score',
    EMPLOYEE: '/api/employee',
    SERVICEREQ: '/api/servicereqs',
    ASSIGNED: '/api/assigned',
    LOGIN: '/api/login',
    SEARCH: '/api/search',
    DEPARTMENT: '/api/department',
    CSV_EXPORT: '/api/csv/export',
    CSV_IMPORT: '/api/csv/import',
};

export type floorPlanConstants = {
    planeWidth: number,
    planeHeight: number,
    eastOffset: number,
    northOffset: number,
}

export type buildingAttributes = {
    sceneCoords: LngLatLike,
    buildingCoords: LngLatLike,
    buildingPaths: string[],
    buildingMaskPath: string,
    buildingRotation: number,
    floorHeight: number,
    buildingMaskCoords: LngLatLike,
    floorPlanPaths: string[]
};


const Pat20SceneCoords: LngLatLike = [-71.26599086652641, 42.09277375925052]
const Pat20BuildingCoords: LngLatLike = [-71.26646779246585, 42.093016005061315]
const Pat20BuildingMaskCoords: LngLatLike = [-71.26629497632113, 42.09248760267727]
export const Patriot20Building: buildingAttributes = {
    sceneCoords: Pat20SceneCoords,
    buildingCoords: Pat20BuildingCoords,
    buildingPaths: ["/public/Pat20Floor.glb", "/public/Pat20Floor.glb", "/public/Pat20Floor.glb", "/public/Pat20Floor.glb"],
    buildingMaskPath: '/Pat20Exterior.glb',
    buildingRotation: -Math.PI/10,
    floorHeight: 20,
    buildingMaskCoords: Pat20BuildingMaskCoords,
    floorPlanPaths: ['/20PatriotPlacePlaceFloorOne', '/20PatriotPlacePlaceFloorTwo', '/20PatriotPlacePlaceFloorThree', '/20PatriotPlacePlaceFloorFour'],
}
export const Pat20FloorPlanConstants: floorPlanConstants = {
    planeWidth: 85,
    planeHeight: 66,
    eastOffset: 43,
    northOffset: -22,
};

const Pat22SceneCoords: LngLatLike = [-71.26696722883923, 42.09258410491776]
const Pat22BuildingCoords: LngLatLike = [-71.26697223199403, 42.09223043183033]
const Pat22BuildingMaskCoords: LngLatLike = [-71.26629497632113, 42.09248760267727]
export const Patriot22Building = {
    sceneCoords: Pat22SceneCoords,
    buildingCoords: Pat22BuildingCoords,
    buildingPaths: ["/public/Pat22Floor.gltf", "/public/Pat22Floor.gltf", "/public/Pat22Floor.gltf", "/public/Pat22Floor.gltf"],
    buildingMaskPath: "Pat20Exterior.glb",
    buildingRotation: -Math.PI/10,
    floorHeight: 20,
    buildingMaskCoords: Pat22BuildingMaskCoords,
    floorPlanPaths: ['/22PatriotPlacePlaceFloorOne', '/22PatriotPlacePlaceFloorTwo', '/22PatriotPlacePlaceFloorThree', '/22PatriotPlacePlaceFloorFour'],
}
export const Pat22FloorPlanConstants: floorPlanConstants = {
    planeWidth: 68,
    planeHeight: 87,
    eastOffset: -2,
    northOffset: 5,
};

const MainSceneCoords: LngLatLike = [-71.106549430016, 42.335842853824396]
const MainBuildingCoords: LngLatLike = [-71.10636459548073, 42.33526357549587]
const MainBuildingMaskCoords: LngLatLike = [-71.10636459548073, 42.33526357549587]
export const MainBuilding = {
    sceneCoords: MainSceneCoords,
    buildingCoords: MainBuildingCoords,
    buildingPaths: ["/MainFloor1.gltf", "/MainFloor2.gltf"], // one per floor
    buildingMaskPath: "/MainExterior.gltf",
    buildingRotation: 0,
    floorHeight: 45,
    buildingMaskCoords: MainBuildingMaskCoords,
    floorPlanPaths: ['/BWMainCampus.png'],
}
export const MainFloorPlanConstants: floorPlanConstants = {
    planeWidth: 223,
    planeHeight: 170,
    eastOffset: 23,
    northOffset: 13,
};

const ChestnutSceneCoords: LngLatLike = [-71.14974760810384, 42.325950820451]
const ChestnutBuildingCoords: LngLatLike = [-71.1500853668773, 42.325693309988054]
const ChestnutBuildingMaskCoords: LngLatLike = [-71.1500853668773, 42.325693309988054]
export const ChestnutBuilding = {
    sceneCoords: ChestnutSceneCoords,
    buildingCoords: ChestnutBuildingCoords,
    buildingPaths: ["/ChestnutFloor1.gltf"], // one per floor
    buildingMaskPath: "/ChestnutExterior.gltf",
    buildingRotation: 0,
    floorHeight: 25,
    buildingMaskCoords: ChestnutBuildingMaskCoords,
    floorPlanPaths: ['/chestnutFloorOne.png'],
}
export const ChestnutFloorPlanConstants: floorPlanConstants = {
    planeWidth: 72,
    planeHeight: 63,
    eastOffset: 5,
    northOffset: 2,
};

const FaulknerSceneCoords: LngLatLike = [-71.12834142530612, 42.30150822410094]
const FaulknerBuildingCoords: LngLatLike = [-71.12855652822122, 42.300928445283546]
const FaulknerBuildingMaskCoords: LngLatLike = [-71.12855652822122, 42.300928445283546]
export const FaulknerBuilding = {
    sceneCoords: FaulknerSceneCoords,
    buildingCoords: FaulknerBuildingCoords,
    buildingPaths: ["/FaulknerFloor1.gltf"], // one per floor
    buildingMaskPath: "/FaulknerExterior.gltf",
    buildingRotation: 0,
    floorHeight: 45,
    buildingMaskCoords: FaulknerBuildingMaskCoords,
    floorPlanPaths: ['/falknerFloorOne.png'],
}
export const FaulknerFloorPlanConstants: floorPlanConstants = {
    planeWidth: 223,
    planeHeight: 170,
    eastOffset: 23,
    northOffset: 13,
};



