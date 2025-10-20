document.addEventListener('DOMContentLoaded', main);

function main() {
    // --- Get DOM Elements ---
    const startScreen = document.getElementById('start-screen');
    const startButton = document.getElementById('start-button');
    const scoreElement = document.getElementById('score');
    const timerElement = document.getElementById('timer');
    const gameOverElement = document.getElementById('game-over');

    // --- Basic Scene Setup ---
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('game-canvas'), antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    const clock = new THREE.Clock(false); // Do not start clock immediately

    // --- Game State Variables ---
    let score, gameOver, shieldActive, isBoosting, gameSpeed, colorIndex;
    let shieldTimeoutId, boostTimeoutId;
    const spawnerIds = [];
    const baseSpeed = 60;
    const NORMAL_FOV = 75, BOOST_FOV = 95;

    // --- Reusable Meshes & Materials ---
    const colorPalette = [new THREE.Color(0xff00ff), new THREE.Color(0x00ffff), new THREE.Color(0xffff00), new THREE.Color(0x00ff00)];
    const carWidth = 1.5, carHeight = 0.8, carDepth = 3;
    const playerCar = new THREE.Group();
    const bodyMaterial = new THREE.MeshPhongMaterial({ color: 0x00ffff, flatShading: true });
    const wheels = [];
    const lineMaterial = new THREE.LineBasicMaterial({ color: colorPalette[0] });
    const edgeLineMaterial = new THREE.LineBasicMaterial({ color: colorPalette[1] });
    const starMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.7 });
    const roadWidth = 10, numLanes = 3, laneWidth = roadWidth / numLanes;
    const lanePositions = [-laneWidth, 0, laneWidth];
    const itemTypes = { obstacle: 0, cube: 1, shield: 2, booster: 3 };
    const allItems = [[], [], [], []]; // obstacles, cubes, shields, boosters

    // --- One-time Scene Population ---
    function initScene() {
        scene.add(new THREE.AmbientLight(0xffffff, 0.6));
        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(0, 10, 5);
        scene.add(directionalLight);

        const carBody = new THREE.Mesh(new THREE.BoxGeometry(carWidth, carHeight * 0.6, carDepth), bodyMaterial);
        playerCar.add(carBody);
        const carCabin = new THREE.Mesh(new THREE.BoxGeometry(carWidth * 0.8, carHeight * 0.5, carDepth * 0.6), new THREE.MeshPhongMaterial({ color: 0x40e0d0, flatShading: true }));
        carCabin.position.y = carHeight * 0.55; carCabin.position.z = -carDepth * 0.1;
        playerCar.add(carCabin);
        const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.3, 24);
        const wheelMat = new THREE.MeshPhongMaterial({ color: 0x333333 });
        const wheelPos = [{x:-carWidth/2-0.15,z:carDepth/3},{x:carWidth/2+0.15,z:carDepth/3},{x:-carWidth/2-0.15,z:-carDepth/3},{x:carWidth/2+0.15,z:-carDepth/3}];
        wheelPos.forEach(pos => { const w = new THREE.Mesh(wheelGeo, wheelMat); w.position.set(pos.x, -carHeight*0.1, pos.z); w.rotation.z = Math.PI/2; playerCar.add(w); wheels.push(w); });
        playerCar.position.set(0, carHeight / 2, 5);
        scene.add(playerCar);

        const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 30000 }, () => (Math.random() - 0.5) * 2000), 3)), starMaterial);
        scene.add(stars);

        const road = new THREE.Mesh(new THREE.PlaneGeometry(roadWidth, 1000), new THREE.MeshPhongMaterial({ color: 0x1a1a1a }));
        road.rotation.x = -Math.PI / 2;
        scene.add(road);
        for (let i = 1; i < numLanes; i++) { scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(i*laneWidth-roadWidth/2,0.01,-500),new THREE.Vector3(i*laneWidth-roadWidth/2,0.01,500)]), lineMaterial)); }
        scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-roadWidth/2,0.01,-500),new THREE.Vector3(-roadWidth/2,0.01,500)]), edgeLineMaterial));
        scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(roadWidth/2,0.01,-500),new THREE.Vector3(roadWidth/2,0.01,500)]), edgeLineMaterial));
        
        camera.position.set(0, 5, 15); camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
    }

    // --- Game Controls & State Management ---
    const targetLane = { value: 0 };
    document.addEventListener('keydown', (e) => { const d = {a:-1,ArrowLeft:-1,d:1,ArrowRight:1}[e.key]; if(d && !gameOver) targetLane.value=Math.max(-1,Math.min(1,targetLane.value+d)); });
    window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });
    startButton.addEventListener('click', startGame);

    function startGame() {
        // Reset state
        score = 0; gameOver = false; shieldActive = false; isBoosting = false; colorIndex = 0;
        gameSpeed = baseSpeed;
        targetLane.value = 0;
        playerCar.position.x = 0;
        camera.fov = NORMAL_FOV;
        camera.updateProjectionMatrix();
        
        // Clear previous game items
        allItems.forEach(arr => arr.forEach(item => scene.remove(item)));
        allItems.forEach(arr => arr.length = 0);
        if (shieldTimeoutId) clearTimeout(shieldTimeoutId);
        if (boostTimeoutId) clearTimeout(boostTimeoutId);

        // Hide menus
        startScreen.style.display = 'none';
        gameOverElement.style.display = 'none';

        // Start spawners
        spawnerIds.push(setInterval(() => spawnItem('obstacle'), 1200));
        spawnerIds.push(setInterval(() => spawnItem('cube'), 1000));
        spawnerIds.push(setInterval(() => spawnItem('shield'), 8000));
        spawnerIds.push(setInterval(() => spawnItem('booster'), 12000));

        clock.start();
        animate();
    }

    function endGame() {
        gameOver = true;
        clock.stop();
        spawnerIds.forEach(id => clearInterval(id));
        spawnerIds.length = 0;
        gameOverElement.style.display = 'block';
    }

    function spawnItem(type) {
        const lane = lanePositions[Math.floor(Math.random() * lanePositions.length)];
        let item, array;
        switch(type) {
            case 'obstacle': item = new THREE.Mesh(new THREE.BoxGeometry(carWidth,carHeight*1.5,carDepth), new THREE.MeshPhongMaterial({color:0xffa500,flatShading:true})); item.position.y=(carHeight*1.5)/2; array=allItems[0]; break;
            case 'cube': item = new THREE.Mesh(new THREE.BoxGeometry(0.7,0.7,0.7), new THREE.MeshPhongMaterial({color:0xffff00,emissive:0xffff00,emissiveIntensity:0.5})); item.position.y=carHeight; array=allItems[1]; break;
            case 'shield': item = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7,0), new THREE.MeshPhongMaterial({color:0x00ff00,emissive:0x00ff00,emissiveIntensity:0.8,transparent:true,opacity:0.8})); item.position.y=carHeight; array=allItems[2]; break;
            case 'booster': item = new THREE.Mesh(new THREE.TorusGeometry(1,0.3,16,100), new THREE.MeshPhongMaterial({color:0x0077ff,emissive:0x0077ff,emissiveIntensity:0.8,wireframe:true})); item.position.y=carHeight; item.rotation.x=Math.PI/2; array=allItems[3]; break;
        }
        item.position.x = lane; item.position.z = -200; array.push(item); scene.add(item);
    }

    // --- Main Animation Loop ---
    function animate() {
        if (gameOver) return;
        requestAnimationFrame(animate);
        const delta = clock.getDelta();
        const speed = gameSpeed * delta;

        // Update colors and FOV
        const colorProgress = (clock.elapsedTime % 5) / 5;
        const nextColorIndex = (colorIndex + 1) % colorPalette.length;
        lineMaterial.color.copy(colorPalette[colorIndex]).lerp(colorPalette[nextColorIndex], colorProgress);
        edgeLineMaterial.color.copy(colorPalette[nextColorIndex]).lerp(colorPalette[colorIndex], colorProgress);
        starMaterial.color.copy(lineMaterial.color);
        if (colorProgress > 0.995) colorIndex = nextColorIndex;
        const fovTarget = isBoosting ? BOOST_FOV : NORMAL_FOV;
        camera.fov += (fovTarget - camera.fov) * 0.1;
        camera.updateProjectionMatrix();

        // Animate scene elements
        wheels.forEach(wheel => { wheel.rotation.x -= speed * 0.5; });
        bodyMaterial.emissive.setHex(isBoosting ? 0x0077ff : (shieldActive ? 0x00ff00 : 0x000000));
        bodyMaterial.emissiveIntensity = (isBoosting || shieldActive) ? 0.5 + Math.sin(clock.elapsedTime * 10) * 0.5 : 0;

        // Update items and check for collisions
        const playerBox = new THREE.Box3().setFromObject(playerCar);
        allItems.forEach((array, type) => {
            array.forEach((item, index) => {
                item.position.z += speed;
                if (type !== itemTypes.obstacle) { item.rotation.y += delta; }
                if (item.position.z > camera.position.z) { scene.remove(item); array.splice(index, 1); return; }
                
                if (playerBox.intersectsBox(new THREE.Box3().setFromObject(item))) {
                    if (type === itemTypes.obstacle) {
                        if (shieldActive) { scene.remove(item); array.splice(index, 1); score += 500; }
                        else if (!isBoosting) { endGame(); }
                    } else {
                        if (type === itemTypes.cube) { score += 1000; }
                        else if (type === itemTypes.shield) { shieldActive = true; if (shieldTimeoutId) clearTimeout(shieldTimeoutId); shieldTimeoutId = setTimeout(() => { shieldActive = false; }, 5000); }
                        else if (type === itemTypes.booster) { isBoosting = true; gameSpeed = baseSpeed * 2; if (boostTimeoutId) clearTimeout(boostTimeoutId); boostTimeoutId = setTimeout(() => { isBoosting = false; gameSpeed = baseSpeed; }, 5000); }
                        scene.remove(item); array.splice(index, 1);
                    }
                }
            });
        });

        // Update player and HUD
        playerCar.position.x += (targetLane.value * laneWidth - playerCar.position.x) * 0.1;
        score += Math.floor(speed);
        scoreElement.innerText = `Score: ${score}`;
        timerElement.innerText = `Time: ${clock.elapsedTime.toFixed(2)}`;
        
        renderer.render(scene, camera);
    }

    // --- Initial Call ---
    initScene();
}
