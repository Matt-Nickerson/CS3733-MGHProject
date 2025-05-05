import mapboxgl, { MercatorCoordinate } from "mapbox-gl";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
// Update import path for types
import { BuildingAttributes } from './types'; 
// Import pNodeZT - adjust path as necessary based on your project structure
import type { pNodeZT } from '../../../../common/src/ZodSchemas';

// Define the CustomLayerInterface type locally if not available globally
// (Ideally, this would come from @types/mapbox-gl if fully supported)
interface CustomLayerInterface {
    id: string;
    type: 'custom';
    renderingMode?: '2d' | '3d';
    onAdd?(map: mapboxgl.Map, gl: WebGLRenderingContext): void;
    onRemove?(map: mapboxgl.Map, gl: WebGLRenderingContext): void;
    prerender?(gl: WebGLRenderingContext, matrix: number[]): void;
    render(gl: WebGLRenderingContext, matrix: number[]): void;
    onContextLost?(): void;
    onContextRestored?(gl: WebGLRenderingContext): void;
}

// MODIFIED: Accept pathNodes as the third parameter
export function createCustomLayer(
    map: mapboxgl.Map,
    attributes: BuildingAttributes,
    pathNodes: pNodeZT[] | null 
): CustomLayerInterface {

    // Keep track of THREE resources for cleanup
    let scene: THREE.Scene | null = null;
    let camera: THREE.Camera | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    const disposables: { dispose?: () => void }[] = []; // Store objects with dispose methods
    let animationFrameId: number | null = null;
    const layerId = `custom-3d-${attributes.buildingPaths.join('-').replace(/[\/\.]/g, '_')}`; // Store the ID


    // --- Helper functions remain mostly the same ---
    async function loadModel(path: string): Promise<THREE.Group> {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(path);
        
        // Revert to Mapbox default building color/opacity
        const targetColor = new THREE.Color('#aac7e9'); 
        const targetOpacity = 0.8;

        // Traverse and update materials after loading
        gltf.scene.traverse((object: THREE.Object3D) => {
            if ((object as THREE.Mesh).isMesh) {
                const mesh = object as THREE.Mesh;
                if (mesh.material) {
                    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                    materials.forEach((mat: THREE.Material) => {
                        if (mat) {
                            if (!disposables.includes(mat)) {
                                disposables.push(mat);
                            }
                            mat.opacity = 0.6;
                            mat.transparent = true;
                            mat.needsUpdate = true;
                        }
                    });
                }
                if (mesh.geometry && !disposables.includes(mesh.geometry)) {
                     disposables.push(mesh.geometry);
                }
            }
        });
        return gltf.scene;
    }

    function calcMeterOffset(from: MercatorCoordinate, to: MercatorCoordinate) {
        const mercatorPerMeter = from.meterInMercatorCoordinateUnits();
        // mercator x: 0=west, 1=east
        const dEast = from.x - to.x;
        const dEastMeter = dEast / mercatorPerMeter;
        // mercator y: 0=north, 1=south
        const dNorth = to.y - from.y;
        const dNorthMeter = dNorth / mercatorPerMeter;
        return {dEastMeter, dNorthMeter};
    }

    // --- Return the CustomLayerInterface object ---
    return {
        id: layerId, // Use the stored ID here
        type: "custom" as const,
        renderingMode: "3d" as const,

        // --- onAdd: Setup THREE.js environment ---
        onAdd: async (mapInstance: mapboxgl.Map, gl: WebGLRenderingContext) => {
            camera = new THREE.Camera();
            scene = new THREE.Scene();

            // rotations
            scene.rotateX(Math.PI/2);
            scene.scale.multiply(new THREE.Vector3(1, 1, -1));

            // create lights - Adjusted for softer look
            // Decrease directional intensity, maybe change position
            const directionalLight = new THREE.DirectionalLight(0xffffff, 0.2); // Reduced intensity from 2
            directionalLight.position.set(0, 70, 100).normalize(); // More frontal/top-down?
            scene.add(directionalLight);

            // Increase ambient intensity
            const ambientLight = new THREE.AmbientLight(0xffffff, 6.5); // Increased intensity from 5, maybe slightly off-white if needed e.g. 0xdddddd
            scene.add(ambientLight);

            // Model loading for markers/buildings (uses attributes)
            const endNodeMarker = await loadModel("/endStar.gltf");
            const buildingMask = await loadModel(attributes.buildingMaskPath); 
            const sceneOriginMercator = MercatorCoordinate.fromLngLat(attributes.sceneCoords);

            // --- Path/Node Generation based on passed pathNodes --- 
            const rawPoints: THREE.Vector3[] = []; // For animation

            // Only render path if pathNodes is valid
            if (pathNodes && pathNodes.length > 0) {
                console.log(`Rendering 3D indoor path with ${pathNodes.length} nodes.`);

                // Material setup
                const lineMaterial = new THREE.LineBasicMaterial({ color: 'blue', linewidth: 2 });
                const dashedMaterial = new THREE.LineDashedMaterial({
                    color: 'blue',
                    dashSize: 1,
                    gapSize: 0.5,
                    linewidth: 2
                });
                disposables.push(lineMaterial, dashedMaterial);

                // Create Node Markers (from pathNodes)
                for (let i = 0; i < pathNodes.length; i++){
                    const node = pathNodes[i];
                    const nodeMercator = MercatorCoordinate.fromLngLat([node.longitude, node.latitude]);
                    const dNode = calcMeterOffset(nodeMercator, sceneOriginMercator);

                    // Add the end marker (star) at the last node position
                    if (i === pathNodes.length - 1){
                        endNodeMarker.position.set(dNode.dEastMeter, 1 + (node.floor - 1) * attributes.floorHeight, dNode.dNorthMeter);
                        scene.add(endNodeMarker);
                    } 
                    // Optionally add intermediate node markers (skip start/end)
                    else if (i > 0) { 
                        let color = 'gray';
                        let radius = 0.5;
                        switch(node.type) { // Use type from pNodeZT
                            case 'Elevator': color = 'skyblue'; radius = 0.7; break; // Elevator nodes
                            case 'Staircase': color = 'orange'; radius = 0.7; break; // Staircase nodes
                            case 'Intermediary': color = 'purple'; break; // General path nodes
                            case 'Location': color = 'yellow'; radius = 0.7; break; // Destination/department nodes
                            case 'Entrance': color = 'green'; radius = 0.7; break; // Building entrances
                            case 'Help_Desk': color = 'red'; break; // Information points
                            case 'Parking': color = 'blue'; break; // Parking related nodes
                            default: color = 'gray'; // Unknown/other types
                        }

                        const nodeGeometry = new THREE.SphereGeometry(radius);
                        const nodeMaterial = new THREE.MeshStandardMaterial({ color: color });
                        disposables.push(nodeGeometry, nodeMaterial);
                        const nodeMarker = new THREE.Mesh(nodeGeometry, nodeMaterial);
                        nodeMarker.position.set(dNode.dEastMeter, 1 + (node.floor - 1) * attributes.floorHeight, dNode.dNorthMeter);
                        scene.add(nodeMarker);
                    }
                    // Potentially add a start marker for the indoor path here if desired
                }

                // Create Line Segments (from pathNodes)
                for (let i = 0; i < pathNodes.length - 1; i++) {
                    const from = pathNodes[i];
                    const to = pathNodes[i + 1];

                    const fromNodeMercator = MercatorCoordinate.fromLngLat([from.longitude, from.latitude]);
                    const toNodeMercator = MercatorCoordinate.fromLngLat([to.longitude, to.latitude]);
                    const dFromNode = calcMeterOffset(fromNodeMercator, sceneOriginMercator);
                    const dToNode = calcMeterOffset(toNodeMercator, sceneOriginMercator);

                    const fromVec = new THREE.Vector3(
                        dFromNode.dEastMeter,
                        1 + (from.floor - 1) * attributes.floorHeight, 
                        dFromNode.dNorthMeter
                    );
                    const toVec = new THREE.Vector3(
                        dToNode.dEastMeter,
                        1 + (to.floor - 1) * attributes.floorHeight, 
                        dToNode.dNorthMeter
                    );

                    const lineGeo = new THREE.BufferGeometry().setFromPoints([fromVec, toVec]);
                    disposables.push(lineGeo);

                    const useDashed = (from.floor !== to.floor || 
                                       from.type === 'Elevator' || 
                                       from.type === 'Staircase' || 
                                       to.type === 'Elevator' || 
                                       to.type === 'Staircase');
                    const line = new THREE.Line(
                        lineGeo,
                        useDashed ? dashedMaterial : lineMaterial
                    );
                    if (useDashed) {
                        line.computeLineDistances();
                    }
                    scene.add(line);
                }

                // Populate rawPoints for animation (from pathNodes)
                for (let i = 0; i < pathNodes.length; i++) {
                    const node = pathNodes[i];
                    const nodeMercator = MercatorCoordinate.fromLngLat([node.longitude, node.latitude]);
                    const offset = calcMeterOffset(nodeMercator, sceneOriginMercator);
                    rawPoints.push(new THREE.Vector3(
                        offset.dEastMeter,
                        1 + (node.floor - 1) * attributes.floorHeight, 
                        offset.dNorthMeter
                    ));
                }

            } else {
                 console.log("No indoor path data provided to createCustomLayer, skipping path rendering.");
            }
            // --- End of Path/Node Generation --- 

            // --- Animation Setup --- 
            // Setup animation objects (sphere, elevator arrow)
            const sphereArrowGeom = new THREE.SphereGeometry(2);
            const sphereArrowMat = new THREE.MeshStandardMaterial({ color: 'blue' });
            disposables.push(sphereArrowGeom, sphereArrowMat);
            const sphereArrow = new THREE.Mesh(sphereArrowGeom, sphereArrowMat);

            const elevatorArrowGeom = new THREE.BoxGeometry(2, 2, 2); // Example shape
            const elevatorArrowMat = new THREE.MeshStandardMaterial({ color: 'blue' });
            disposables.push(elevatorArrowGeom, elevatorArrowMat);
            const elevatorArrow = new THREE.Mesh(elevatorArrowGeom, elevatorArrowMat);
            scene.add(sphereArrow, elevatorArrow);

            // Start animation only if there are points
            if (rawPoints.length > 1) {
                let subpathIndex = 0;
                let progress = 0;
                function animateArrowOnPath() {
                    if (!scene || !pathNodes) { // Check scene and pathNodes exist
                        animationFrameId = null; 
                        return;
                    }

                    if (subpathIndex >= rawPoints.length - 1) {
                        subpathIndex = 0;
                        progress = 0;
                    }
                    
                    // Determine arrow type based on pathNodes types/floor changes
                    if (subpathIndex + 1 < pathNodes.length) {
                        const startNode = pathNodes[subpathIndex];
                        const endNode = pathNodes[subpathIndex+1];
                        const floorChange = startNode.floor !== endNode.floor;
                        const isVertical = startNode.type === 'Elevator' || 
                                          startNode.type === 'Staircase' || 
                                          endNode.type === 'Elevator' || 
                                          endNode.type === 'Staircase';

                        elevatorArrow.visible = isVertical || floorChange;
                        sphereArrow.visible = !elevatorArrow.visible;
                    } else {
                        elevatorArrow.visible = false;
                        sphereArrow.visible = true;
                    }

                    const start = rawPoints[subpathIndex];
                    const end = rawPoints[subpathIndex + 1];
                    const dir = new THREE.Vector3().subVectors(end, start);
                    const length = dir.length(); 
                    if (length === 0) {
                        progress = 1; 
                    } else {
                        dir.normalize();
                        const arrowSpeed = 0.5 / length; 
                        progress += arrowSpeed;
                    }

                    const pos = new THREE.Vector3().lerpVectors(start, end, Math.min(progress, 1));
                    sphereArrow.position.copy(pos); 
                    elevatorArrow.position.copy(pos);

                    animationFrameId = requestAnimationFrame(animateArrowOnPath);

                    if (progress >= 1) {
                        subpathIndex++;
                        progress = 0;
                    }
                }
                animateArrowOnPath(); // Start animation
            } else {
                // Hide arrows if no path
                sphereArrow.visible = false;
                elevatorArrow.visible = false;
            }
            // --- End Animation Setup ---

            // --- Building Model Loading (Uses attributes) --- 
            const buildingMercator = MercatorCoordinate.fromLngLat(attributes.buildingCoords);
            const dBuilding = calcMeterOffset(buildingMercator, sceneOriginMercator);

            for (let i = 0; i < attributes.floorHeight; i++) { // Check: Should this be attributes.numFloors?
                if (attributes.buildingPaths[i]) {
                    const floor = await loadModel(attributes.buildingPaths[i]);
                    floor.scale.multiply(new THREE.Vector3(1, 1, -1))
                    floor.rotateY(attributes.buildingRotation) 
                    floor.position.set(dBuilding.dEastMeter, i * attributes.floorHeight - 1.8, dBuilding.dNorthMeter);
                    scene.add(floor)
                } else {
                    console.warn(`Missing model path for floor ${i+1}`);
                }
            }
            
            const buildingMaskMercator = MercatorCoordinate.fromLngLat(attributes.buildingMaskCoords);
            const dBuildingMask = calcMeterOffset(buildingMaskMercator, sceneOriginMercator);
            buildingMask.position.set(dBuildingMask.dEastMeter, 0, dBuildingMask.dNorthMeter)
            buildingMask.scale.multiply(new THREE.Vector3(1, 1, -1))
            buildingMask.rotateY(attributes.buildingRotation) 
            scene.add(buildingMask)

            // setup the THREE.js renderer
            renderer = new THREE.WebGLRenderer({
                canvas: mapInstance.getCanvas(),
                context: gl,
                antialias: true,
            });
            renderer.autoClear = false;
        },

        // --- Render: Draw the THREE.js scene ---
        render: (gl: WebGLRenderingContext, matrix: number[]) => {
            if (!scene || !camera || !renderer) return;

            const sceneOriginMercator = MercatorCoordinate.fromLngLat(attributes.sceneCoords);
            const sceneTransform = {
                translateX: sceneOriginMercator.x,
                translateY: sceneOriginMercator.y,
                translateZ: sceneOriginMercator.z,
                scale: sceneOriginMercator.meterInMercatorCoordinateUnits()
            };

            const m = new THREE.Matrix4().fromArray(matrix);
            const l = new THREE.Matrix4()
                .makeTranslation(sceneTransform.translateX, sceneTransform.translateY, sceneTransform.translateZ)
                .scale(new THREE.Vector3(sceneTransform.scale, -sceneTransform.scale, sceneTransform.scale));

            camera.projectionMatrix = m.multiply(l);
            renderer.resetState();
            renderer.render(scene, camera);
            map.triggerRepaint(); // Important: Request Mapbox redraw
        },

        // --- onRemove: Cleanup THREE.js resources ---
        onRemove: (mapInstance: mapboxgl.Map, gl: WebGLRenderingContext) => {
            console.log(`Removing custom layer: ${layerId}`); // Use the stored layerId variable
            // Stop animation loop
            if (animationFrameId !== null) {
                cancelAnimationFrame(animationFrameId);
                animationFrameId = null;
            }

            // Dispose of geometries, materials, textures, etc.
            if (scene) {
                 // Recursively remove and dispose objects
                 const disposeObject = (obj: THREE.Object3D) => {
                    if ((obj as THREE.Mesh).isMesh) {
                        const mesh = obj as THREE.Mesh;
                        if (mesh.geometry) mesh.geometry.dispose();
                        if (mesh.material) {
                             const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                             materials.forEach((mat: THREE.Material | null) => {
                                 if (mat) {
                                     // Dispose textures if they exist
                                     Object.values(mat).forEach((value: any) => {
                                         if (value && typeof value === 'object' && value.isTexture) {
                                             (value as THREE.Texture).dispose();
                                         }
                                     });
                                     mat.dispose();
                                 }
                             });
                         }
                    } else if ((obj as THREE.Line).isLine) {
                        const line = obj as THREE.Line;
                        if (line.geometry) line.geometry.dispose();
                        if (line.material) {
                             const materials = Array.isArray(line.material) ? line.material : [line.material];
                             materials.forEach((mat: THREE.Material | null) => mat?.dispose());
                         }
                    }
                    // Recursively dispose children
                    while(obj.children.length > 0) {
                         disposeObject(obj.children[0]);
                         obj.remove(obj.children[0]); // Remove child after disposal
                    }
                 };

                 disposeObject(scene);
                 scene = null; // Clear scene reference
            }

             // Dispose of tracked disposables (redundant if scene traversal works, but safe)
             disposables.forEach(item => item?.dispose?.());
             disposables.length = 0; // Clear array


            // Dispose of renderer
            if (renderer) {
                renderer.dispose();
                renderer = null;
            }

            camera = null;

            console.log(`Custom layer removed and cleaned up: ${layerId}`); // Use the stored layerId variable
        }
    };
} 