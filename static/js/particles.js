(() => {
  const canvas = document.getElementById('thermalCanvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Offscreen buffer for true depth-of-field blur on far background particles
  const farCanvas = document.createElement('canvas');
  const farCtx = farCanvas.getContext('2d');

  const prefersReducedMotion =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const COOL_RGB = { r: 56, g: 189, b: 248 };   // #38bdf8 (Low-pressure Evaporator)
  const MID_RGB  = { r: 125, g: 211, b: 252 };  // #7dd3fc (Ice vapor transition)
  const WARM_RGB = { r: 245, g: 158, b: 11 };   // #f59e0b (High-pressure Condenser)
  const HOT_RGB  = { r: 251, g: 146, b: 60 };   // #fb923c

  // CH2FCF3 (R-134a) 3D tetrahedral coordinates (in normalized molecular units)
  const R134A_ATOMS = [
    { el: 'C', x: -0.78, y:  0.00, z:  0.00, r: 9.5 },  // 0: C1 (-CF3)
    { el: 'C', x:  0.78, y:  0.00, z:  0.00, r: 9.5 },  // 1: C2 (-CH2F)
    { el: 'F', x: -1.42, y:  1.05, z:  0.00, r: 8.2 },  // 2: F1
    { el: 'F', x: -1.42, y: -0.52, z:  0.91, r: 8.2 },  // 3: F2
    { el: 'F', x: -1.42, y: -0.52, z: -0.91, r: 8.2 },  // 4: F3
    { el: 'F', x:  1.42, y: -1.04, z:  0.00, r: 8.2 },  // 5: F4
    { el: 'H', x:  1.28, y:  0.48, z:  0.78, r: 5.5 },  // 6: H1
    { el: 'H', x:  1.28, y:  0.48, z: -0.78, r: 5.5 }   // 7: H2
  ];

  const R134A_BONDS = [
    [0, 1],
    [0, 2], [0, 3], [0, 4],
    [1, 5], [1, 6], [1, 7]
  ];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let molecules = [];
  let vaporParticles = [];
  let rafId = null;

  const pointer = {
    x: -9999,
    y: -9999,
    targetX: -9999,
    targetY: -9999,
    active: false,
    normX: 0,
    normY: 0,
    targetNormX: 0,
    targetNormY: 0
  };

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function getThermalColor(x, y) {
    // Cool cyan on bottom-left (Evaporator), transitioning smoothly to warm amber on top-right (Condenser)
    const nx = clamp(x / Math.max(width, 1), 0, 1);
    const ny = clamp(1 - y / Math.max(height, 1), 0, 1);
    const t = clamp(nx * 0.65 + ny * 0.35, 0, 1);

    let r, g, b;
    if (t < 0.45) {
      const k = t / 0.45;
      r = Math.round(lerp(COOL_RGB.r, MID_RGB.r, k));
      g = Math.round(lerp(COOL_RGB.g, MID_RGB.g, k));
      b = Math.round(lerp(COOL_RGB.b, MID_RGB.b, k));
    } else if (t < 0.78) {
      const k = (t - 0.45) / 0.33;
      r = Math.round(lerp(MID_RGB.r, WARM_RGB.r, k));
      g = Math.round(lerp(MID_RGB.g, WARM_RGB.g, k));
      b = Math.round(lerp(MID_RGB.b, WARM_RGB.b, k));
    } else {
      const k = (t - 0.78) / 0.22;
      r = Math.round(lerp(WARM_RGB.r, HOT_RGB.r, k));
      g = Math.round(lerp(WARM_RGB.g, HOT_RGB.g, k));
      b = Math.round(lerp(WARM_RGB.b, HOT_RGB.b, k));
    }
    return { r, g, b, t };
  }

  function rgba(c, a) {
    return `rgba(${c.r}, ${c.g}, ${c.b}, ${a})`;
  }

  function createEntities() {
    const area = width * height;
    const isMobile = width < 700;
    const molCount = clamp(Math.round(area / (isMobile ? 120000 : 95000)), 7, 16);
    const vaporCount = clamp(Math.round(area / (isMobile ? 22000 : 18000)), 36, 85);

    molecules = [];
    for (let i = 0; i < molCount; i++) {
      // Layer 0: far blurred background, 1: midground, 2: near crisp foreground
      const layer = i % 3 === 0 ? 0 : (i % 3 === 1 ? 1 : 2);
      const scale = layer === 0 ? lerp(11, 15, Math.random()) :
                    layer === 1 ? lerp(15, 21, Math.random()) :
                                  lerp(21, 28, Math.random());
      molecules.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: lerp(0.10, 0.28, Math.random()) * (Math.random() < 0.25 ? -1 : 1),
        vy: lerp(-0.24, -0.06, Math.random()),
        ox: 0,
        oy: 0,
        ovx: 0,
        ovy: 0,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: lerp(-0.0045, 0.0045, Math.random()),
        vry: lerp(-0.006, 0.006, Math.random()),
        vrz: lerp(-0.003, 0.003, Math.random()),
        scale,
        layer,
        alpha: layer === 0 ? 0.36 : layer === 1 ? 0.56 : 0.72,
        labelType: i % 2 === 0 ? 'R-134a' : 'CH₂FCF₃',
        phase: Math.random() * Math.PI * 2
      });
    }

    vaporParticles = [];
    for (let i = 0; i < vaporCount; i++) {
      const layer = i < vaporCount * 0.42 ? 0 : (i < vaporCount * 0.82 ? 1 : 2);
      const radius = layer === 0 ? lerp(3.5, 9.0, Math.random()) :
                     layer === 1 ? lerp(1.8, 4.2, Math.random()) :
                                   lerp(1.4, 3.0, Math.random());
      vaporParticles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: lerp(0.08, 0.38, Math.random()),
        vy: lerp(-0.42, -0.10, Math.random()),
        ox: 0,
        oy: 0,
        radius,
        layer,
        alpha: layer === 0 ? lerp(0.14, 0.28, Math.random()) :
               layer === 1 ? lerp(0.25, 0.52, Math.random()) :
                             lerp(0.38, 0.75, Math.random()),
        wobblePhase: Math.random() * Math.PI * 2,
        wobbleSpeed: lerp(0.012, 0.028, Math.random()),
        wobbleAmp: lerp(0.15, 0.48, Math.random())
      });
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Half-res offscreen buffer boosts DOF blur softness & performance
    farCanvas.width = Math.max(1, Math.floor(width * 0.5));
    farCanvas.height = Math.max(1, Math.floor(height * 0.5));
    if (farCtx) {
      farCtx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    }

    createEntities();
  }

  function rotatePoint(p, rx, ry, rz) {
    // Rotate X
    const cosX = Math.cos(rx), sinX = Math.sin(rx);
    const y1 = p.y * cosX - p.z * sinX;
    const z1 = p.y * sinX + p.z * cosX;

    // Rotate Y
    const cosY = Math.cos(ry), sinY = Math.sin(ry);
    const x2 = p.x * cosY + z1 * sinY;
    const z2 = -p.x * sinY + z1 * cosY;

    // Rotate Z
    const cosZ = Math.cos(rz), sinZ = Math.sin(rz);
    const x3 = x2 * cosZ - y1 * sinZ;
    const y3 = x2 * sinZ + y1 * cosZ;

    return { x: x3, y: y3, z: z2 };
  }

  function drawSphere3D(targetCtx, cx, cy, r, el, thermal, alpha) {
    let baseR, baseG, baseB, specR, specG, specB;

    if (el === 'C') {
      // Carbon: deep metallic slate with subtle thermal rim
      baseR = Math.round(lerp(40, thermal.r, 0.30));
      baseG = Math.round(lerp(56, thermal.g, 0.30));
      baseB = Math.round(lerp(78, thermal.b, 0.30));
      specR = 200; specG = 230; specB = 255;
    } else if (el === 'F') {
      // Fluorine: vibrant thermodynamic cyan -> amber sphere
      baseR = thermal.r;
      baseG = thermal.g;
      baseB = thermal.b;
      specR = 240; specG = 250; specB = 255;
    } else {
      // Hydrogen: icy translucent pearl
      baseR = Math.round(lerp(205, thermal.r, 0.18));
      baseG = Math.round(lerp(232, thermal.g, 0.18));
      baseB = Math.round(lerp(250, thermal.b, 0.18));
      specR = 255; specG = 255; specB = 255;
    }

    // Soft thermal aura
    const aura = targetCtx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 2.1);
    aura.addColorStop(0, `rgba(${baseR}, ${baseG}, ${baseB}, ${0.22 * alpha})`);
    aura.addColorStop(1, `rgba(${baseR}, ${baseG}, ${baseB}, 0)`);
    targetCtx.fillStyle = aura;
    targetCtx.beginPath();
    targetCtx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
    targetCtx.fill();

    // 3D sphere shading gradient
    const hx = cx - r * 0.32;
    const hy = cy - r * 0.34;
    const grad = targetCtx.createRadialGradient(hx, hy, r * 0.08, cx, cy, r);
    grad.addColorStop(0.0, `rgba(${specR}, ${specG}, ${specB}, ${0.95 * alpha})`);
    grad.addColorStop(0.28, `rgba(${Math.min(255, baseR + 45)}, ${Math.min(255, baseG + 45)}, ${Math.min(255, baseB + 45)}, ${0.92 * alpha})`);
    grad.addColorStop(0.75, `rgba(${baseR}, ${baseG}, ${baseB}, ${0.88 * alpha})`);
    grad.addColorStop(1.0, `rgba(${Math.round(baseR * 0.28)}, ${Math.round(baseG * 0.28)}, ${Math.round(baseB * 0.35)}, ${0.95 * alpha})`);

    targetCtx.fillStyle = grad;
    targetCtx.beginPath();
    targetCtx.arc(cx, cy, r, 0, Math.PI * 2);
    targetCtx.fill();

    // Subtle crisp rim highlight
    targetCtx.strokeStyle = `rgba(${specR}, ${specG}, ${specB}, ${0.24 * alpha})`;
    targetCtx.lineWidth = 0.8;
    targetCtx.stroke();
  }

  function drawMolecule(targetCtx, mol, px, py) {
    const drawX = mol.x + mol.ox + px;
    const drawY = mol.y + mol.oy + py;
    const thermal = getThermalColor(drawX, drawY);
    const perspective = 6.5;

    const projected = R134A_ATOMS.map((atom, idx) => {
      const rot = rotatePoint(atom, mol.rx, mol.ry, mol.rz);
      const pScale = perspective / (perspective - rot.z);
      return {
        idx,
        el: atom.el,
        sx: drawX + rot.x * mol.scale * pScale,
        sy: drawY + rot.y * mol.scale * pScale,
        sz: rot.z,
        sr: (atom.r * (mol.scale / 20)) * pScale
      };
    });

    // Sort bonds by average Z (back to front)
    const sortedBonds = R134A_BONDS.map(([a, b]) => ({
      a: projected[a],
      b: projected[b],
      z: (projected[a].sz + projected[b].sz) * 0.5
    })).sort((u, v) => u.z - v.z);

    for (const bond of sortedBonds) {
      targetCtx.beginPath();
      targetCtx.moveTo(bond.a.sx, bond.a.sy);
      targetCtx.lineTo(bond.b.sx, bond.b.sy);
      targetCtx.strokeStyle = rgba(thermal, 0.34 * mol.alpha);
      targetCtx.lineWidth = Math.max(1.4, (mol.scale / 11) * 1.6);
      targetCtx.lineCap = 'round';
      targetCtx.stroke();

      targetCtx.beginPath();
      targetCtx.moveTo(bond.a.sx, bond.a.sy);
      targetCtx.lineTo(bond.b.sx, bond.b.sy);
      targetCtx.strokeStyle = `rgba(241, 245, 249, ${0.22 * mol.alpha})`;
      targetCtx.lineWidth = 0.8;
      targetCtx.stroke();
    }

    // Sort atoms back to front
    const sortedAtoms = [...projected].sort((u, v) => u.sz - v.sz);
    for (const atom of sortedAtoms) {
      drawSphere3D(targetCtx, atom.sx, atom.sy, atom.sr, atom.el, thermal, mol.alpha);
    }

    // Subtle chemical label on mid and near layers
    if (mol.layer >= 1) {
      const labelY = drawY + mol.scale * 1.95;
      targetCtx.save();
      targetCtx.font = `600 ${mol.layer === 2 ? 11 : 9.5}px "JetBrains Mono", monospace`;
      targetCtx.textAlign = 'center';
      targetCtx.fillStyle = rgba(thermal, mol.layer === 2 ? 0.45 : 0.30);
      targetCtx.fillText(mol.labelType, drawX, labelY);
      targetCtx.restore();
    }
  }

  function drawVaporParticle(targetCtx, p, px, py) {
    const drawX = p.x + p.ox + px;
    const drawY = p.y + p.oy + py;
    const thermal = getThermalColor(drawX, drawY);
    const glowR = p.radius * (p.layer === 0 ? 3.2 : 2.6);

    const grad = targetCtx.createRadialGradient(drawX, drawY, 0, drawX, drawY, glowR);
    grad.addColorStop(0, `rgba(248, 250, 252, ${p.alpha * 0.9})`);
    grad.addColorStop(0.28, rgba(thermal, p.alpha * 0.85));
    grad.addColorStop(1, rgba(thermal, 0));

    targetCtx.fillStyle = grad;
    targetCtx.beginPath();
    targetCtx.arc(drawX, drawY, glowR, 0, Math.PI * 2);
    targetCtx.fill();
  }

  function applyInteractionAndStep(item, isMolecule) {
    // Update base position
    if (isMolecule) {
      item.x += item.vx;
      item.y += item.vy;
      item.rx += item.vrx;
      item.ry += item.vry;
      item.rz += item.vrz;
    } else {
      item.wobblePhase += item.wobbleSpeed;
      item.x += item.vx + Math.sin(item.wobblePhase) * item.wobbleAmp;
      item.y += item.vy;
    }

    // Wrap smoothly around viewport margins
    const pad = isMolecule ? 90 : 30;
    if (item.x > width + pad) item.x = -pad;
    if (item.x < -pad) item.x = width + pad;
    if (item.y < -pad) item.y = height + pad;
    if (item.y > height + pad) item.y = -pad;

    // Gentle mouse repulsion
    if (pointer.active) {
      const dx = (item.x + item.ox) - pointer.x;
      const dy = (item.y + item.oy) - pointer.y;
      const distSq = dx * dx + dy * dy;
      const radius = isMolecule ? 185 : 140;
      if (distSq < radius * radius && distSq > 1) {
        const dist = Math.sqrt(distSq);
        const force = (1 - dist / radius) * (isMolecule ? 2.4 : 1.9) * (item.layer * 0.35 + 0.45);
        const nx = dx / dist;
        const ny = dy / dist;
        if (isMolecule) {
          item.ovx += nx * force * 0.35;
          item.ovy += ny * force * 0.35;
        } else {
          item.ox += nx * force * 1.4;
          item.oy += ny * force * 1.4;
        }
      }
    }

    // Smooth spring-back damping
    if (isMolecule) {
      item.ovx = (item.ovx - item.ox * 0.015) * 0.88;
      item.ovy = (item.ovy - item.oy * 0.015) * 0.88;
      item.ox += item.ovx;
      item.oy += item.ovy;
    } else {
      item.ox *= 0.94;
      item.oy *= 0.94;
    }
  }

  function renderFrame(animate) {
    // Ease pointer and parallax
    pointer.x = lerp(pointer.x, pointer.targetX, 0.14);
    pointer.y = lerp(pointer.y, pointer.targetY, 0.14);
    pointer.normX = lerp(pointer.normX, pointer.targetNormX, 0.06);
    pointer.normY = lerp(pointer.normY, pointer.targetNormY, 0.06);

    ctx.clearRect(0, 0, width, height);

    if (animate) {
      for (const p of vaporParticles) applyInteractionAndStep(p, false);
      for (const m of molecules) applyInteractionAndStep(m, true);
    }

    // Layer 0 (Far Background) -> render to offscreen buffer for soft Depth-of-Field blur
    if (farCtx) {
      farCtx.clearRect(0, 0, width, height);
      const px0 = -pointer.normX * 8;
      const py0 = -pointer.normY * 8;
      for (const p of vaporParticles) {
        if (p.layer === 0) drawVaporParticle(farCtx, p, px0, py0);
      }
      for (const m of molecules) {
        if (m.layer === 0) drawMolecule(farCtx, m, px0, py0);
      }

      ctx.save();
      if ('filter' in ctx) {
        ctx.filter = 'blur(3.2px)';
      }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(farCanvas, 0, 0, width, height);
      ctx.restore();
    }

    // Layer 1 (Midground)
    const px1 = -pointer.normX * 18;
    const py1 = -pointer.normY * 18;
    for (const p of vaporParticles) {
      if (p.layer === 1) drawVaporParticle(ctx, p, px1, py1);
    }
    for (const m of molecules) {
      if (m.layer === 1) drawMolecule(ctx, m, px1, py1);
    }

    // Layer 2 (Foreground crisp depth plane)
    const px2 = -pointer.normX * 30;
    const py2 = -pointer.normY * 30;
    for (const p of vaporParticles) {
      if (p.layer === 2) drawVaporParticle(ctx, p, px2, py2);
    }
    for (const m of molecules) {
      if (m.layer === 2) drawMolecule(ctx, m, px2, py2);
    }
  }

  function loop() {
    renderFrame(true);
    rafId = window.requestAnimationFrame(loop);
  }

  function handlePointerMove(clientX, clientY) {
    pointer.active = true;
    pointer.targetX = clientX;
    pointer.targetY = clientY;
    pointer.targetNormX = (clientX / Math.max(width, 1) - 0.5) * 2;
    pointer.targetNormY = (clientY / Math.max(height, 1) - 0.5) * 2;
  }

  window.addEventListener('mousemove', (e) => {
    handlePointerMove(e.clientX, e.clientY);
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches.length > 0) {
      handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });

  document.addEventListener('mouseleave', () => {
    pointer.active = false;
    pointer.targetNormX = 0;
    pointer.targetNormY = 0;
  });

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 120);
  });

  resize();
  if (prefersReducedMotion) {
    renderFrame(false);
  } else {
    rafId = window.requestAnimationFrame(loop);
  }
})();
