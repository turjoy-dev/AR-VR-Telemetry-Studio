import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Flag,
  Play,
  Radio,
  Send,
  Square,
  Zap,
} from 'lucide-react';
import { postEvents } from '../api.js';
import { SCHEMA_META } from '../constants/schemas.js';

const DEVICE_OPTIONS = ['Meta Quest 3', 'Apple Vision Pro', 'PC WebXR'];
const LEVEL_SEQUENCE = ['lvl_1', 'lvl_2', 'lvl_3'];
const MAX_FEED_EVENTS = 50;

const CRASH_SCENARIOS = [
  {
    error_code: 'GPU_OOM',
    stack_trace:
      'VulkanMemoryAllocator::AllocDeviceMemory(512MB) failed at vk_heap.cpp:318',
  },
  {
    error_code: 'TRACKING_LOST',
    stack_trace:
      'OpenXR::LocateSpace returned XR_SPACE_LOCATION_INVALID at slam_tracker.cpp:142',
  },
];

const TARGET_SPECS = [
  { id: 'target_cube_1', shape: 'cube', color: 0x4f46e5, pos: [-3.2, 2.1, -4.6] },
  { id: 'target_octa_2', shape: 'octa', color: 0x10b981, pos: [0.0, 2.7, -5.2] },
  { id: 'target_cube_3', shape: 'cube', color: 0xf59e0b, pos: [3.2, 2.0, -4.5] },
  { id: 'target_octa_4', shape: 'octa', color: 0x6366f1, pos: [-2.4, 1.3, -2.8] },
  { id: 'target_cube_5', shape: 'cube', color: 0x34d399, pos: [2.5, 1.4, -2.9] },
  { id: 'target_octa_6', shape: 'octa', color: 0xfbbf24, pos: [0.2, 1.2, -3.4] },
];

function createSimUserId() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `vr_user_${rand}`;
}

function createSessionId() {
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 6);
  return `vr_sess_${stamp}_${rand}`;
}

function roundTo(value, decimals = 3) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function randomTargetPosition() {
  const x = roundTo((Math.random() - 0.5) * 7.6, 2);
  const y = roundTo(1.1 + Math.random() * 2.1, 2);
  const z = roundTo(-2.4 - Math.random() * 3.6, 2);
  return new THREE.Vector3(x, y, z);
}

function getEventBadgeMeta(eventType) {
  switch (eventType) {
    case 'session_start':
    case 'session_end':
      return {
        label: 'SESSION',
        className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      };
    case 'level_start':
    case 'level_complete':
      return {
        label: 'LEVEL',
        className: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'interaction':
      return {
        label: 'INTERACT',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'pose':
      return {
        label: 'POSE',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
    case 'crash':
      return {
        label: 'CRASH',
        className: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    default:
      return {
        label: eventType.toUpperCase(),
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

function formatEventTime(iso) {
  try {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const ms = String(d.getMilliseconds()).padStart(3, '0');
    return `${hh}:${mm}:${ss}.${ms}`;
  } catch {
    return iso;
  }
}

function summarizeEvent(ev) {
  switch (ev.event_type) {
    case 'session_start':
      return `Started session · ${ev.device_model}`;
    case 'session_end':
      return `Ended session ${ev.session_id.slice(-6)}`;
    case 'level_start':
      return `Entered ${ev.level_id}`;
    case 'level_complete':
      return `Completed ${ev.level_id} · score ${ev.score ?? 0}`;
    case 'interaction':
      return `${ev.interaction_type} ${ev.target_id} (${ev.level_id}) · score ${ev.score}`;
    case 'pose':
      return `pos(${ev.pos_x?.toFixed(2)}, ${ev.pos_y?.toFixed(2)}, ${ev.pos_z?.toFixed(2)}) · ${ev.fps?.toFixed(0)} fps`;
    case 'crash':
      return `${ev.error_code} · ${ev.fps?.toFixed(1)} fps`;
    default:
      return ev.event_type;
  }
}

export default function VRSimulator({ onEventsSynced }) {
  const mountRef = useRef(null);

  // Simulator UI state
  const [sessionActive, setSessionActive] = useState(false);
  const [levelIdx, setLevelIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [fpsDisplay, setFpsDisplay] = useState(60);
  const [deviceModel, setDeviceModel] = useState('Meta Quest 3');
  const [crashFlash, setCrashFlash] = useState(null);
  const [idleHint, setIdleHint] = useState(false);

  // Telemetry queue & sync state
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncedCount, setSyncedCount] = useState(0);
  const [isFlushing, setIsFlushing] = useState(false);
  const [flushError, setFlushError] = useState(null);
  const [lastLatency, setLastLatency] = useState(null);
  const [feed, setFeed] = useState([]);

  // Refs for stable Three.js + interval closures
  const userIdRef = useRef(createSimUserId());
  const sessionIdRef = useRef(null);
  const sessionActiveRef = useRef(false);
  const levelIdRef = useRef(LEVEL_SEQUENCE[0]);
  const scoreRef = useRef(0);
  const deviceModelRef = useRef(deviceModel);
  const lastTsMsRef = useRef(0);
  const crashCounterRef = useRef(0);

  const cameraPoseRef = useRef({
    pos_x: 0,
    pos_y: 1.7,
    pos_z: 2.2,
    rot_x: 0,
    rot_y: 0,
    rot_z: 0,
  });
  const measuredFpsRef = useRef(60.0);

  const queueRef = useRef([]);
  const flushingRef = useRef(false);
  const onEventsSyncedRef = useRef(onEventsSynced);

  useEffect(() => {
    deviceModelRef.current = deviceModel;
  }, [deviceModel]);

  useEffect(() => {
    onEventsSyncedRef.current = onEventsSynced;
  }, [onEventsSynced]);

  const nextMonotonicIso = useCallback(() => {
    const now = Date.now();
    const tsMs = now > lastTsMsRef.current ? now : lastTsMsRef.current + 5;
    lastTsMsRef.current = tsMs;
    return new Date(tsMs).toISOString();
  }, []);

  const enqueueEvent = useCallback(
    (eventType, extra = {}) => {
      if (!sessionIdRef.current) return null;

      const eventPayload = {
        user_id: userIdRef.current,
        session_id: sessionIdRef.current,
        event_type: eventType,
        ts: nextMonotonicIso(),
        device_model: deviceModelRef.current,
        app_version: '1.0.0',
        ...extra,
      };

      queueRef.current.push(eventPayload);
      setQueuedCount(queueRef.current.length);

      const feedItem = {
        ...eventPayload,
        _key: `${eventPayload.ts}-${Math.random().toString(36).slice(2, 7)}`,
      };
      setFeed((prev) => [feedItem, ...prev].slice(0, MAX_FEED_EVENTS));

      return eventPayload;
    },
    [nextMonotonicIso]
  );

  const flushQueue = useCallback(async () => {
    if (flushingRef.current || queueRef.current.length === 0) return;

    flushingRef.current = true;
    setIsFlushing(true);

    const batch = queueRef.current.splice(0, queueRef.current.length);
    setQueuedCount(queueRef.current.length);

    try {
      const result = await postEvents(batch);
      setSyncedCount((prev) => prev + (result?.inserted ?? batch.length));
      if (result?.timing_ms) {
        setLastLatency(result.timing_ms);
      }
      setFlushError(null);
      if (typeof onEventsSyncedRef.current === 'function') {
        onEventsSyncedRef.current(result?.inserted ?? batch.length);
      }
    } catch (err) {
      // Preserve unsent batch at the front of the queue so zero events are lost
      queueRef.current = [...batch, ...queueRef.current];
      setQueuedCount(queueRef.current.length);
      setFlushError(
        err?.message || 'Unable to reach FastAPI backend. Queued events retained.'
      );
    } finally {
      flushingRef.current = false;
      setIsFlushing(false);
    }
  }, []);

  // Auto-flush every 3 seconds when queue is non-empty
  useEffect(() => {
    const interval = setInterval(() => {
      if (queueRef.current.length > 0 && !flushingRef.current) {
        flushQueue();
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [flushQueue]);

  // 500ms high-frequency pose sampler while session is active
  useEffect(() => {
    if (!sessionActive) return undefined;

    const timer = setInterval(() => {
      if (!sessionActiveRef.current) return;
      const pose = cameraPoseRef.current;
      enqueueEvent('pose', {
        pos_x: roundTo(pose.pos_x, 3),
        pos_y: roundTo(pose.pos_y, 3),
        pos_z: roundTo(pose.pos_z, 3),
        rot_x: roundTo(pose.rot_x, 3),
        rot_y: roundTo(pose.rot_y, 3),
        rot_z: roundTo(pose.rot_z, 3),
        fps: roundTo(measuredFpsRef.current, 1),
      });
    }, 500);

    return () => clearInterval(timer);
  }, [sessionActive, enqueueEvent]);

  // Session Control Handlers
  const handleStartSession = () => {
    const newSessionId = createSessionId();
    sessionIdRef.current = newSessionId;
    sessionActiveRef.current = true;
    levelIdRef.current = LEVEL_SEQUENCE[0];
    scoreRef.current = 0;

    setSessionActive(true);
    setLevelIdx(0);
    setScore(0);
    setIdleHint(false);

    enqueueEvent('session_start');
    enqueueEvent('level_start', { level_id: LEVEL_SEQUENCE[0] });
  };

  const handleCompleteLevel = () => {
    if (!sessionActiveRef.current) return;
    const currentLevel = levelIdRef.current;
    const currentScore = scoreRef.current;

    enqueueEvent('level_complete', {
      level_id: currentLevel,
      score: currentScore,
    });

    const nextIdx = (levelIdx + 1) % LEVEL_SEQUENCE.length;
    const nextLevel = LEVEL_SEQUENCE[nextIdx];
    levelIdRef.current = nextLevel;
    setLevelIdx(nextIdx);

    enqueueEvent('level_start', { level_id: nextLevel });
  };

  const handleSimulateCrash = () => {
    if (!sessionActiveRef.current) return;
    const scenario =
      CRASH_SCENARIOS[crashCounterRef.current % CRASH_SCENARIOS.length];
    crashCounterRef.current += 1;

    const lowFps = roundTo(9.5 + Math.random() * 12.0, 1);
    enqueueEvent('crash', {
      error_code: scenario.error_code,
      stack_trace: scenario.stack_trace,
      fps: lowFps,
    });

    setCrashFlash(scenario.error_code);
    setTimeout(() => {
      setCrashFlash(null);
    }, 600);
  };

  const handleEndSession = () => {
    if (!sessionActiveRef.current) return;
    enqueueEvent('session_end');
    sessionActiveRef.current = false;
    setSessionActive(false);
    flushQueue();
  };

  // Three.js Interactive 3D VR Scene with ResizeObserver & complete cleanup
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 720;
    const height = container.clientHeight || 560;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020617);
    scene.fog = new THREE.FogExp2(0x020617, 0.055);

    const camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 100);
    let yaw = 0;
    let pitch = -0.06;
    let targetYaw = 0;
    let targetPitch = -0.06;
    const orbitRadius = 2.6;
    const lookAnchor = new THREE.Vector3(0, 1.7, -4.0);

    camera.position.set(0, 1.7, 2.2);
    camera.lookAt(lookAnchor);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    // Arena Lighting
    const ambientLight = new THREE.AmbientLight(0x94a3b8, 0.75);
    scene.add(ambientLight);

    const indigoLight = new THREE.PointLight(0x4f46e5, 34, 24);
    indigoLight.position.set(-5.5, 4.5, -2.5);
    scene.add(indigoLight);

    const emeraldLight = new THREE.PointLight(0x10b981, 30, 24);
    emeraldLight.position.set(5.5, 4.0, -3.5);
    scene.add(emeraldLight);

    const amberLight = new THREE.PointLight(0xf59e0b, 20, 22);
    amberLight.position.set(0, 5.5, 1.5);
    scene.add(amberLight);

    // Perspective Grid Floor & Glowing Arena Ring
    const grid = new THREE.GridHelper(36, 36, 0x4f46e5, 0x1e293b);
    grid.position.y = 0;
    scene.add(grid);

    const ringGeo = new THREE.RingGeometry(4.8, 4.92, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.25,
    });
    const arenaRing = new THREE.Mesh(ringGeo, ringMat);
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.set(0, 0.02, -3.8);
    scene.add(arenaRing);

    // Subtle Starfield Backdrop Particles
    const starCount = 240;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      starPositions[i * 3] = (Math.random() - 0.5) * 34;
      starPositions[i * 3 + 1] = 1.5 + Math.random() * 14;
      starPositions[i * 3 + 2] = -3 - Math.random() * 24;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x94a3b8,
      size: 0.07,
      transparent: true,
      opacity: 0.55,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // 6 Floating Glowing Geometric Targets
    const targetMeshes = [];
    const targetEntries = TARGET_SPECS.map((spec, idx) => {
      const geo =
        spec.shape === 'cube'
          ? new THREE.BoxGeometry(0.72, 0.72, 0.72)
          : new THREE.OctahedronGeometry(0.52, 0);

      const mat = new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: spec.color,
        emissiveIntensity: 0.45,
        roughness: 0.22,
        metalness: 0.4,
      });

      const mesh = new THREE.Mesh(geo, mat);
      const basePos = new THREE.Vector3(...spec.pos);
      mesh.position.copy(basePos);
      mesh.userData = { targetId: spec.id, index: idx };

      // Crisp wireframe edge accent
      const edgeGeo = new THREE.EdgesGeometry(geo);
      const edgeMat = new THREE.LineBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.35,
      });
      const edges = new THREE.LineSegments(edgeGeo, edgeMat);
      mesh.add(edges);

      scene.add(mesh);
      targetMeshes.push(mesh);

      return {
        id: spec.id,
        mesh,
        material: mat,
        baseColor: new THREE.Color(spec.color),
        desiredPos: basePos.clone(),
        bobPhase: idx * 1.15,
        rotSpeedX: 0.006 + idx * 0.0012,
        rotSpeedY: 0.01 + idx * 0.0014,
        flashUntil: 0,
      };
    });

    // Pointer Interaction (Orbit Drag + Raycast Hover/Click)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-99, -99);
    let hoveredEntry = null;
    let isDragging = false;
    let pointerDownPos = { x: 0, y: 0 };
    let prevPointerPos = { x: 0, y: 0 };
    let totalDragDist = 0;

    function updatePointerNdc(clientX, clientY) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    }

    function pickTarget() {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(targetMeshes, false);
      if (hits.length === 0) return null;
      const hitMesh = hits[0].object;
      return targetEntries.find((entry) => entry.mesh === hitMesh) || null;
    }

    function onPointerDown(e) {
      isDragging = true;
      totalDragDist = 0;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      prevPointerPos = { x: e.clientX, y: e.clientY };
      updatePointerNdc(e.clientX, e.clientY);
    }

    function onPointerMove(e) {
      updatePointerNdc(e.clientX, e.clientY);

      if (isDragging) {
        const dx = e.clientX - prevPointerPos.x;
        const dy = e.clientY - prevPointerPos.y;
        totalDragDist += Math.hypot(dx, dy);
        prevPointerPos = { x: e.clientX, y: e.clientY };

        targetYaw -= dx * 0.0055;
        targetPitch = Math.max(
          -0.55,
          Math.min(0.45, targetPitch - dy * 0.0045)
        );
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }

      const hit = pickTarget();
      hoveredEntry = hit;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
    }

    function onPointerUp(e) {
      const wasClick =
        isDragging &&
        totalDragDist < 6 &&
        Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y) < 6;
      isDragging = false;

      updatePointerNdc(e.clientX, e.clientY);
      const hit = pickTarget();
      hoveredEntry = hit;
      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';

      if (wasClick && hit) {
        hit.flashUntil = performance.now() + 260;
        hit.desiredPos.copy(randomTargetPosition());

        if (sessionActiveRef.current) {
          const nextScore = scoreRef.current + 100;
          scoreRef.current = nextScore;
          setScore(nextScore);
          enqueueEvent('interaction', {
            level_id: levelIdRef.current,
            target_id: hit.id,
            interaction_type: 'click',
            score: nextScore,
          });
        } else {
          setIdleHint(true);
        }
      }
    }

    function onPointerLeave() {
      isDragging = false;
      hoveredEntry = null;
      renderer.domElement.style.cursor = 'grab';
    }

    const domEl = renderer.domElement;
    domEl.style.cursor = 'grab';
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointerleave', onPointerLeave);

    // ResizeObserver for crisp responsive viewport
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextW = Math.max(1, Math.floor(entry.contentRect.width));
        const nextH = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = nextW / nextH;
        camera.updateProjectionMatrix();
        renderer.setSize(nextW, nextH, false);
      }
    });
    resizeObserver.observe(container);

    // Animation loop + real FPS measurement
    let rafId = 0;
    let frameCount = 0;
    let lastFpsSample = performance.now();
    const whiteFlash = new THREE.Color(0xffffff);

    function animate(now) {
      rafId = requestAnimationFrame(animate);

      // Measure real FPS every 500ms
      frameCount += 1;
      const dtFps = now - lastFpsSample;
      if (dtFps >= 500) {
        const fps = (frameCount * 1000) / dtFps;
        measuredFpsRef.current = Math.min(120, Math.max(1, fps));
        setFpsDisplay(Math.round(measuredFpsRef.current));
        frameCount = 0;
        lastFpsSample = now;
      }

      // Smooth damped camera orbit
      yaw += (targetYaw - yaw) * 0.1;
      pitch += (targetPitch - pitch) * 0.1;

      const camX = Math.sin(yaw) * orbitRadius;
      const camZ = -1.2 + Math.cos(yaw) * (orbitRadius + 1.0);
      const camY = 1.7 + Math.sin(pitch) * 1.4;
      camera.position.set(camX, camY, camZ);
      camera.lookAt(
        lookAnchor.x - Math.sin(yaw) * 0.8,
        lookAnchor.y + pitch * 1.6,
        lookAnchor.z
      );

      cameraPoseRef.current = {
        pos_x: camera.position.x,
        pos_y: camera.position.y,
        pos_z: camera.position.z,
        rot_x: camera.rotation.x,
        rot_y: camera.rotation.y,
        rot_z: camera.rotation.z,
      };

      const tSec = now * 0.001;

      // Animate floating targets
      for (const entry of targetEntries) {
        entry.mesh.rotation.x += entry.rotSpeedX;
        entry.mesh.rotation.y += entry.rotSpeedY;

        const bobY = Math.sin(tSec * 1.6 + entry.bobPhase) * 0.14;
        entry.mesh.position.x += (entry.desiredPos.x - entry.mesh.position.x) * 0.09;
        entry.mesh.position.y +=
          (entry.desiredPos.y + bobY - entry.mesh.position.y) * 0.09;
        entry.mesh.position.z += (entry.desiredPos.z - entry.mesh.position.z) * 0.09;

        const isFlashing = now < entry.flashUntil;
        const isHovered = hoveredEntry === entry;

        if (isFlashing) {
          entry.material.color.copy(whiteFlash);
          entry.material.emissive.copy(whiteFlash);
          entry.material.emissiveIntensity = 1.8;
          entry.mesh.scale.lerp(new THREE.Vector3(1.28, 1.28, 1.28), 0.35);
        } else if (isHovered) {
          entry.material.color.copy(entry.baseColor);
          entry.material.emissive.copy(entry.baseColor);
          entry.material.emissiveIntensity = 1.15;
          entry.mesh.scale.lerp(new THREE.Vector3(1.16, 1.16, 1.16), 0.2);
        } else {
          entry.material.color.copy(entry.baseColor);
          entry.material.emissive.copy(entry.baseColor);
          entry.material.emissiveIntensity = 0.45;
          entry.mesh.scale.lerp(new THREE.Vector3(1.0, 1.0, 1.0), 0.15);
        }
      }

      renderer.render(scene, camera);
    }

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointerleave', onPointerLeave);

      scene.traverse((obj) => {
        if (obj.geometry && typeof obj.geometry.dispose === 'function') {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else if (typeof obj.material.dispose === 'function') {
            obj.material.dispose();
          }
        }
      });

      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    };
  }, [enqueueEvent]);

  const currentLevelLabel = LEVEL_SEQUENCE[levelIdx];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 8 Columns: Interactive 3D VR Viewport */}
      <section className="lg:col-span-8 bg-slate-950 rounded-xl overflow-hidden relative h-[560px] border border-slate-800 shadow-sm select-none">
        {/* Three.js Canvas Mount */}
        <div ref={mountRef} className="w-full h-full" />

        {/* 600ms Crash Error Overlay */}
        {crashFlash && (
          <div className="pointer-events-none absolute inset-0 z-20 bg-rose-600/35 border-2 border-rose-500 flex items-center justify-center animate-pulse">
            <div className="px-5 py-3 rounded-xl bg-slate-950/90 border border-rose-500/80 text-center shadow-lg">
              <div className="flex items-center justify-center gap-2 text-rose-400 font-mono text-sm font-bold">
                <AlertTriangle className="w-4 h-4" />
                <span>FATAL XR FAULT · {crashFlash}</span>
              </div>
              <p className="text-[11px] font-mono text-rose-200/90 mt-1">
                Crash event captured &amp; queued for all 3 PostgreSQL schemas
              </p>
            </div>
          </div>
        )}

        {/* Top-Left Translucent HUD */}
        <div className="absolute top-3.5 left-3.5 z-10 flex flex-wrap items-center gap-2 backdrop-blur-md bg-slate-900/75 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-100 shadow-lg">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-semibold ${
              sessionActive
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                : 'bg-slate-700/70 text-slate-300 border border-white/10'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                sessionActive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'
              }`}
            />
            {sessionActive ? 'LIVE' : 'IDLE'}
          </span>

          <div className="h-4 w-px bg-white/15" />

          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span>
              <span className="text-slate-400">Level </span>
              <strong className="text-white">{currentLevelLabel}</strong>
            </span>
            <span>
              <span className="text-slate-400">Score </span>
              <strong className="text-emerald-300">{score}</strong>
            </span>
            <span>
              <span className="text-slate-400">FPS </span>
              <strong className="text-indigo-300">{fpsDisplay}</strong>
            </span>
          </div>

          <div className="h-4 w-px bg-white/15 hidden sm:block" />

          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
            <span className="text-slate-400">Device</span>
            <select
              value={deviceModel}
              onChange={(e) => setDeviceModel(e.target.value)}
              className="bg-slate-800/90 text-slate-100 border border-white/15 rounded-md px-2 py-0.5 text-[11px] font-medium focus:outline-none focus:ring-1 focus:ring-indigo-400 cursor-pointer"
            >
              {DEVICE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Top-Right Subtle Instruction Hint */}
        <div className="hidden sm:flex absolute top-3.5 right-3.5 z-10 items-center gap-1.5 backdrop-blur-md bg-slate-900/75 border border-white/10 rounded-xl px-3 py-2 text-[11px] text-slate-300 shadow-lg">
          <Radio className="w-3.5 h-3.5 text-indigo-400" />
          <span>Click glowing targets · Drag to look around</span>
        </div>

        {/* Idle Click Nudge */}
        {idleHint && !sessionActive && (
          <div className="absolute top-16 left-3.5 z-10 backdrop-blur-md bg-indigo-950/85 border border-indigo-400/40 rounded-lg px-3 py-1.5 text-[11px] text-indigo-200 shadow">
            Click <strong>Start Session</strong> below to log target hits &amp; 500ms pose streams to PostgreSQL.
          </div>
        )}

        {/* Bottom Control Bar */}
        <div className="absolute bottom-3.5 left-3.5 right-3.5 z-10 flex flex-wrap items-center justify-between gap-2 backdrop-blur-md bg-slate-900/75 border border-white/10 rounded-xl px-3 py-2.5 shadow-lg">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleStartSession}
              disabled={sessionActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Session</span>
            </button>

            <button
              type="button"
              onClick={handleCompleteLevel}
              disabled={!sessionActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Complete Level</span>
            </button>

            <button
              type="button"
              onClick={handleSimulateCrash}
              disabled={!sessionActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Simulate Crash</span>
            </button>

            <button
              type="button"
              onClick={handleEndSession}
              disabled={!sessionActive}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-700 text-slate-100 hover:bg-slate-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              <span>End Session</span>
            </button>
          </div>

          <span className="text-[11px] font-mono text-slate-400 hidden md:inline">
            {sessionActive
              ? 'Pose tick: 2 Hz · Auto-flush: 3s'
              : 'Ready to stream live events'}
          </span>
        </div>
      </section>

      {/* Right 4 Columns: Live Telemetry Stream */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl shadow-sm h-[560px] flex flex-col overflow-hidden">
        {/* Stream Header */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Live Telemetry Stream
              </h2>
            </div>
            <button
              type="button"
              onClick={flushQueue}
              disabled={queuedCount === 0 || isFlushing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Send className="w-3 h-3" />
              <span>{isFlushing ? 'Flushing...' : 'Flush Now'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              Queued: {queuedCount}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-mono font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Synced: {syncedCount}
            </span>
          </div>
        </div>

        {/* Mini Per-Schema Write Latency Strip */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: SCHEMA_META.wide.color }}
            />
            Wide: {lastLatency ? `${lastLatency.wide.toFixed(1)} ms` : '-- ms'}
          </span>
          <span className="text-slate-300">·</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: SCHEMA_META.event.color }}
            />
            Event: {lastLatency ? `${lastLatency.event.toFixed(1)} ms` : '-- ms'}
          </span>
          <span className="text-slate-300">·</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: SCHEMA_META.document.color }}
            />
            Doc: {lastLatency ? `${lastLatency.document.toFixed(1)} ms` : '-- ms'}
          </span>
        </div>

        {/* Flush Error Banner (retains queued events) */}
        {flushError && (
          <div className="mx-3 mt-3 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div className="leading-snug">
              <p className="font-semibold">Flush failed — events preserved</p>
              <p className="text-[11px] text-rose-700 mt-0.5">{flushError}</p>
            </div>
          </div>
        )}

        {/* Scrollable Event Feed (latest 50) */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {feed.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10">
              <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                <Radio className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-slate-700">
                No telemetry emitted yet
              </p>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                Press <strong>Start Session</strong> in the 3D VR viewport to
                capture live 6-DoF pose streams, target clicks, level completions,
                and simulated crashes into all 3 PostgreSQL schemas.
              </p>
            </div>
          ) : (
            feed.map((ev) => {
              const badge = getEventBadgeMeta(ev.event_type);
              return (
                <div
                  key={ev._key}
                  className="px-4 py-2.5 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${badge.className}`}
                    >
                      {badge.label}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {formatEventTime(ev.ts)}
                    </span>
                  </div>
                  <p className="text-xs font-mono text-slate-700 truncate">
                    {summarizeEvent(ev)}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
