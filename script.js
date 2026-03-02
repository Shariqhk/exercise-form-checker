// ─── STATE ───────────────────────────────────────────────────────────────────
let selectedExercise = 'curl';
let isRunning = false;
let repCount = 0;
let repPhase = 'down'; // 'up' | 'down' | 'standing' | 'squatting'
let smoothAngles = {};
let pose = null;
let camera = null;
let frameAngles = {};

// ─── EXERCISE DEFINITIONS ─────────────────────────────────────────────────────
const EXERCISES = {
  curl: {
    name: 'Dumbbell Curl',
    tips: [
      'Keep elbows pinned to your sides throughout the movement',
      'Supinate your wrists at the top of the curl',
      'Lower the weight slowly — 2 seconds down',
      'Avoid swinging your torso for momentum',
    ],
    angles: ['leftElbow', 'rightElbow'],
    angleLabels: { leftElbow: 'LEFT ELBOW', rightElbow: 'RIGHT ELBOW' },
    angleRange: { leftElbow: [30, 160], rightElbow: [30, 160] },
    checkForm(angles) {
      const feedback = [];
      const lElbow = angles.leftElbow;
      const rElbow = angles.rightElbow;

      if (lElbow !== undefined && rElbow !== undefined) {
        const diff = Math.abs(lElbow - rElbow);
        if (diff > 25) {
          feedback.push({ type: 'bad', name: 'SYMMETRY', msg: 'Both arms should curl at the same height. One arm is lagging behind.' });
        } else {
          feedback.push({ type: 'good', name: 'SYMMETRY', msg: 'Great! Both arms are moving in sync.' });
        }
      }

      if (lElbow !== undefined) {
        if (lElbow < 40) feedback.push({ type: 'good', name: 'LEFT RANGE', msg: 'Good full curl at the top!' });
        else if (lElbow > 150) feedback.push({ type: 'good', name: 'LEFT RANGE', msg: 'Good full extension at the bottom.' });
        else if (lElbow < 90) feedback.push({ type: 'good', name: 'LEFT CURL', msg: 'Curl looks strong on the left.' });
      }

      const elbowFlare = angles.leftShoulderAngle;
      if (elbowFlare !== undefined && elbowFlare > 30) {
        feedback.push({ type: 'warn', name: 'ELBOW FLARE', msg: 'Keep your elbows pinned to your sides — avoid letting them drift forward.' });
      }

      return feedback;
    },
    repDetect(angles) {
      const avg = ((angles.leftElbow || 160) + (angles.rightElbow || 160)) / 2;
      return { value: avg, upThreshold: 60, downThreshold: 140 };
    }
  },

  lateral: {
    name: 'Lateral Raise',
    tips: [
      'Lead with your elbows, not your hands',
      'Raise to shoulder height — no higher (avoid impingement)',
      'Keep a slight bend in the elbow throughout',
      'Control the descent — don\'t just drop the weights',
    ],
    angles: ['leftShoulder', 'rightShoulder'],
    angleLabels: { leftShoulder: 'LEFT SHOULDER', rightShoulder: 'RIGHT SHOULDER' },
    angleRange: { leftShoulder: [0, 90], rightShoulder: [0, 90] },
    checkForm(angles) {
      const feedback = [];
      const ls = angles.leftShoulder;
      const rs = angles.rightShoulder;

      if (ls !== undefined && rs !== undefined) {
        const diff = Math.abs(ls - rs);
        if (diff > 20) {
          feedback.push({ type: 'bad', name: 'SYMMETRY', msg: 'One arm is higher than the other. Try to raise both arms evenly.' });
        } else {
          feedback.push({ type: 'good', name: 'SYMMETRY', msg: 'Arms are raising evenly — great control!' });
        }

        const maxShoulder = Math.max(ls, rs);
        if (maxShoulder > 100) {
          feedback.push({ type: 'warn', name: 'HEIGHT', msg: 'You\'re raising above shoulder height — risk of impingement. Stop at shoulder level.' });
        } else if (maxShoulder > 60) {
          feedback.push({ type: 'good', name: 'HEIGHT', msg: 'Good raise height — at or near shoulder level.' });
        }
      }

      return feedback;
    },
    repDetect(angles) {
      const avg = ((angles.leftShoulder || 0) + (angles.rightShoulder || 0)) / 2;
      return { value: avg, upThreshold: 55, downThreshold: 20 };
    }
  },

  squat: {
    name: 'Squat',
    tips: [
      'Knees should track over your 2nd & 3rd toes',
      'Keep your chest up — avoid excessive forward lean',
      'Hip crease should go below knee at the bottom',
      'Drive through your heels on the way up',
    ],
    angles: ['leftKnee', 'rightKnee', 'hipAngle'],
    angleLabels: { leftKnee: 'LEFT KNEE', rightKnee: 'RIGHT KNEE', hipAngle: 'HIP HINGE' },
    angleRange: { leftKnee: [70, 170], rightKnee: [70, 170], hipAngle: [60, 170] },
    checkForm(angles) {
      const feedback = [];
      const lKnee = angles.leftKnee;
      const rKnee = angles.rightKnee;
      const hip = angles.hipAngle;

      if (lKnee !== undefined && rKnee !== undefined) {
        const diff = Math.abs(lKnee - rKnee);
        if (diff > 20) {
          feedback.push({ type: 'bad', name: 'KNEE SYMMETRY', msg: 'Uneven squat detected. One knee is bending more than the other — check for imbalances.' });
        } else if (Math.min(lKnee, rKnee) < 100) {
          feedback.push({ type: 'good', name: 'DEPTH', msg: 'Good squat depth!' });
        }

        if (Math.min(lKnee, rKnee) < 75) {
          feedback.push({ type: 'good', name: 'DEPTH', msg: 'Excellent depth — below parallel!' });
        }
      }

      if (hip !== undefined) {
        if (hip < 80) {
          feedback.push({ type: 'bad', name: 'FORWARD LEAN', msg: 'Too much forward lean. Keep your chest up and torso more upright.' });
        } else if (hip >= 80) {
          feedback.push({ type: 'good', name: 'POSTURE', msg: 'Good upright posture — chest is up.' });
        }
      }

      return feedback;
    },
    repDetect(angles) {
      const avg = ((angles.leftKnee || 170) + (angles.rightKnee || 170)) / 2;
      return { value: avg, upThreshold: 150, downThreshold: 120 };
    }
  }
};

// ─── UTILS ───────────────────────────────────────────────────────────────────
function calcAngle(a, b, c) {
  const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let angle = Math.abs(radians * 180 / Math.PI);
  if (angle > 180) angle = 360 - angle;
  return angle;
}

function smooth(key, value, alpha = 0.35) {
  if (smoothAngles[key] === undefined) smoothAngles[key] = value;
  smoothAngles[key] = alpha * value + (1 - alpha) * smoothAngles[key];
  return smoothAngles[key];
}

// ─── POSE CALLBACK ────────────────────────────────────────────────────────────
function onResults(results) {
  const canvas = document.getElementById('canvas');
  const video = document.getElementById('video');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');

  // Draw mirrored video frame so the full image is visible
  ctx.save();
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);
  ctx.restore();

  if (!results.poseLandmarks) return;

  const lm = results.poseLandmarks;

  // Draw skeleton and keypoints in mirrored space
  ctx.save();
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  drawConnectors(ctx, lm, POSE_CONNECTIONS, { color: 'rgba(200,241,53,0.55)', lineWidth: 2.5 });
  lm.forEach((pt) => {
    if (pt.visibility < 0.5) return;
    ctx.beginPath();
    ctx.arc(pt.x * canvas.width, pt.y * canvas.height, 5, 0, 2 * Math.PI);
    ctx.fillStyle = '#c8f135';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
  ctx.restore();

  // ─ ANGLE CALCULATIONS ─
  const angles = {};
  const W = canvas.width, H = canvas.height;

  // Elbow angles
  if (lm[11] && lm[13] && lm[15]) angles.leftElbow = smooth('leftElbow', calcAngle(lm[11], lm[13], lm[15]));
  if (lm[12] && lm[14] && lm[16]) angles.rightElbow = smooth('rightElbow', calcAngle(lm[12], lm[14], lm[16]));

  // Shoulder abduction (lateral raise)
  if (lm[11] && lm[13]) {
    const dy = lm[13].y - lm[11].y, dx = lm[13].x - lm[11].x;
    angles.leftShoulder = smooth('leftShoulder', Math.abs(Math.atan2(-dy, Math.abs(dx)) * 180 / Math.PI));
  }
  if (lm[12] && lm[14]) {
    const dy = lm[14].y - lm[12].y, dx = lm[14].x - lm[12].x;
    angles.rightShoulder = smooth('rightShoulder', Math.abs(Math.atan2(-dy, Math.abs(dx)) * 180 / Math.PI));
  }

  // Knee angles (squat)
  if (lm[23] && lm[25] && lm[27]) angles.leftKnee = smooth('leftKnee', calcAngle(lm[23], lm[25], lm[27]));
  if (lm[24] && lm[26] && lm[28]) angles.rightKnee = smooth('rightKnee', calcAngle(lm[24], lm[26], lm[28]));

  // Hip hinge (back angle from vertical)
  if (lm[11] && lm[23] && lm[25]) angles.hipAngle = smooth('hipAngle', calcAngle(lm[11], lm[23], lm[25]));

  // Shoulder elbow angle for curl flare
  if (lm[11] && lm[13]) {
    const dx = Math.abs(lm[13].x - lm[11].x) * W;
    const dy = Math.abs(lm[13].y - lm[11].y) * H;
    angles.leftShoulderAngle = smooth('leftShoulderAngle', Math.atan2(dx, dy) * 180 / Math.PI);
  }

  frameAngles = angles;

  // Draw angle labels on canvas
  drawAngleLabel(ctx, lm, angles, W, H);

  // ─ REP COUNTING ─
  const ex = EXERCISES[selectedExercise];
  const rep = ex.repDetect(angles);
  if (rep) {
    if (selectedExercise === 'squat') {
        // Squat: detect phase changes but do not count reps (unreliable for squats)
        if (repPhase === 'standing' && rep.value < rep.upThreshold) {
          repPhase = 'squatting';
          showPhase('DOWN ↓');
        } else if (repPhase === 'squatting' && rep.value > rep.downThreshold) {
          repPhase = 'standing';
          // Intentionally not incrementing `repCount` for squats due to detection instability
          showPhase('UP ↑');
      }
    } else if (selectedExercise === 'lateral') {
      // Lateral raise: count rep when arms go UP then come back DOWN
      if (repPhase === 'down' && rep.value > rep.upThreshold) {
        repPhase = 'up';
        showPhase('UP ↑');
      } else if (repPhase === 'up' && rep.value < rep.downThreshold) {
        repPhase = 'down';
        repCount++;
        document.getElementById('repCount').textContent = repCount;
        document.getElementById('repCount').classList.add('flash');
        setTimeout(() => document.getElementById('repCount').classList.remove('flash'), 300);
        showPhase('DOWN ↓');
      }
    } else {
      // Curl: count when arm curls UP (angle decreases) then comes back down
      if (repPhase === 'down' && rep.value < rep.upThreshold) {
        repPhase = 'up';
        showPhase('CURL ↑');
      } else if (repPhase === 'up' && rep.value > rep.downThreshold) {
        repPhase = 'down';
        repCount++;
        document.getElementById('repCount').textContent = repCount;
        document.getElementById('repCount').classList.add('flash');
        setTimeout(() => document.getElementById('repCount').classList.remove('flash'), 300);
        showPhase('DOWN ↓');
      }
    }
  }

  // ─ FEEDBACK ─
  updateFeedback(angles, ex);
}

function drawAngleLabel(ctx, lm, angles, W, H) {
  const pairs = [
    { key: 'leftElbow', lmIdx: 13 },
    { key: 'rightElbow', lmIdx: 14 },
    { key: 'leftKnee', lmIdx: 25 },
    { key: 'rightKnee', lmIdx: 26 },
  ];

  ctx.save();
  ctx.translate(W, 0);
  ctx.scale(-1, 1);
  ctx.font = 'bold 13px DM Mono, monospace';
  ctx.textAlign = 'center';

  pairs.forEach(({ key, lmIdx }) => {
    if (angles[key] === undefined) return;
    const pt = lm[lmIdx];
    if (!pt || pt.visibility < 0.5) return;
    const x = pt.x * W, y = pt.y * H;
    const val = Math.round(angles[key]) + '°';
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(x - 22, y - 26, 44, 20);
    ctx.fillStyle = '#c8f135';
    ctx.fillText(val, x, y - 11);
  });

  ctx.restore();
}

let phaseTimeout;
function showPhase(text) {
  const el = document.getElementById('phaseOverlay');
  el.textContent = text;
  el.style.opacity = '1';
  clearTimeout(phaseTimeout);
  phaseTimeout = setTimeout(() => el.style.opacity = '0', 800);
}

// ─── FEEDBACK UI ─────────────────────────────────────────────────────────────
let lastFeedbackUpdate = 0;
function updateFeedback(angles, ex) {
  const now = Date.now();
  if (now - lastFeedbackUpdate < 400) return;
  lastFeedbackUpdate = now;

  const feedback = ex.checkForm(angles);
  const container = document.getElementById('dynamicContent');

  const angleKeys = ex.angles;
  const angleRange = ex.angleRange;
  const angleLabels = ex.angleLabels;

  let html = `<div class="feedback-area"><div class="section-label">Live Feedback</div>`;

  if (feedback.length === 0) {
    html += `<div class="feedback-card"><div class="feedback-msg" style="color:var(--muted)">Detecting pose…</div></div>`;
  } else {
    feedback.forEach(f => {
      html += `
        <div class="feedback-card ${f.type}">
          <div class="feedback-header">
            <div class="feedback-dot"></div>
            <div class="feedback-name">${f.name}</div>
          </div>
          <div class="feedback-msg">${f.msg}</div>
        </div>`;
    });
  }

  html += `</div><div class="angle-bars"><div class="section-label">Joint Angles</div>`;

  angleKeys.forEach(key => {
    const val = angles[key];
    const range = angleRange[key];
    const label = angleLabels[key];
    if (val === undefined || !range) return;
    const pct = Math.min(100, Math.max(0, ((val - range[0]) / (range[1] - range[0])) * 100));
    const isGood = val >= range[0] && val <= range[1];
    html += `
      <div class="angle-bar-item">
        <div class="angle-bar-header">
          <span class="angle-bar-label">${label}</span>
          <span class="angle-bar-value">${Math.round(val)}°</span>
        </div>
        <div class="angle-bar-track">
          <div class="angle-bar-fill" style="width:${pct}%;background:${isGood ? 'var(--good)' : 'var(--bad)'}"></div>
        </div>
      </div>`;
  });

  html += `</div><div class="tips-section"><div class="section-label">Form Tips</div>`;
  ex.tips.forEach(tip => {
    html += `<div class="tip-item">${tip}</div>`;
  });
  html += `</div>`;

  container.innerHTML = html;
}

// ─── CAMERA CONTROL ───────────────────────────────────────────────────────────
function selectExercise(ex, btn) {
  selectedExercise = ex;
  document.querySelectorAll('.exercise-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  repCount = 0;
  repPhase = ex === 'squat' ? 'standing' : 'down';
  smoothAngles = {};
  document.getElementById('repCount').textContent = '0';

  const repOverlay = document.querySelector('.rep-overlay');
  if (repOverlay) repOverlay.style.display = ex === 'squat' ? 'none' : 'flex';

  if (!isRunning) {
    document.getElementById('dynamicContent').innerHTML = `
      <div class="idle-message">
        <div class="big">${EXERCISES[ex].name.toUpperCase().split(' ')[0]}</div>
        <p>Press START CAMERA to begin detecting your form for ${EXERCISES[ex].name}.</p>
      </div>`;
  }
}

async function toggleCamera() {
  if (isRunning) {
    stopCamera();
  } else {
    await startCamera();
  }
}

async function startCamera() {
  const btn = document.getElementById('startBtn');
  btn.textContent = 'LOADING…';
  btn.disabled = true;
  setStatus('LOADING', false);

  try {
    if (!pose) {
      pose = new Pose({ locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${f}` });
      pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 });
      pose.onResults(onResults);
    }

    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720, facingMode: 'user' } });
    const video = document.getElementById('video');
    video.srcObject = stream;
    document.getElementById('cameraPlaceholder').style.opacity = '0';
    video.onloadedmetadata = () => {
      video.style.opacity = '1';
    };

    camera = new Camera(video, {
      onFrame: async () => { await pose.send({ image: video }); },
      width: 1280, height: 720
    });
    await camera.start();

    isRunning = true;
    btn.textContent = 'STOP CAMERA';
    btn.classList.add('stop');
    btn.disabled = false;
    setStatus('ACTIVE', true);

  } catch (e) {
    console.error(e);
    btn.textContent = 'START CAMERA';
    btn.disabled = false;
    setStatus('ERROR', false);
    document.getElementById('dynamicContent').innerHTML = `
      <div class="idle-message">
        <div class="big" style="font-size:1.5rem;color:var(--bad)">ERROR</div>
        <p style="color:var(--bad)">Camera access denied or not available. Please allow camera permissions and try again.</p>
      </div>`;
  }
}

function stopCamera() {
  const video = document.getElementById('video');
  if (video.srcObject) {
    video.srcObject.getTracks().forEach(t => t.stop());
    video.srcObject = null;
  }
  if (camera) { try { camera.stop(); } catch(e){} }

  const ctx = document.getElementById('canvas').getContext('2d');
  ctx.clearRect(0, 0, document.getElementById('canvas').width, document.getElementById('canvas').height);

  document.getElementById('cameraPlaceholder').style.opacity = '1';
  video.style.opacity = '0';

  isRunning = false;
  repCount = 0;
  repPhase = selectedExercise === 'squat' ? 'standing' : 'down';
  smoothAngles = {};
  document.getElementById('repCount').textContent = '0';

  const btn = document.getElementById('startBtn');
  btn.textContent = 'START CAMERA';
  btn.classList.remove('stop');
  setStatus('READY', false);

  document.getElementById('dynamicContent').innerHTML = `
    <div class="idle-message">
      <div class="big">READY</div>
      <p>Start the camera and perform your exercise. Real-time form feedback will appear here.</p>
    </div>`;
}

function setStatus(text, active) {
  document.getElementById('statusText').textContent = text;
  const dot = document.getElementById('statusDot');
  dot.className = 'status-dot' + (active ? ' active' : '');
}

// Ensure rep overlay visibility matches the selected exercise on load
(function() {
  const repOverlay = document.querySelector('.rep-overlay');
  if (!repOverlay) return;
  repOverlay.style.display = selectedExercise === 'squat' ? 'none' : 'flex';
})();