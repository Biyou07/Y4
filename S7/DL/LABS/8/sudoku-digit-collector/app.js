(() => {
  'use strict';

  const EMPTY = -1;

  // Game & dataset state
  const state = {
    size: 10,          // 10 (0-9) or 9 (1-9)
    boxRows: 2,
    boxCols: 5,
    puzzle: [],        // initial clues
    board: [],         // current board values
    solution: [],      // unique ground-truth solution
    cellImages: {},    // "r,c" -> dataURL
    selectedCell: null,// { r, c } or null
    bonusZeroMode: false,
    mistakes: 0,
    samples: [],       // staged labeled samples
    filterDigit: 'all',
    currentStrokeWidth: 18,
    hasInk: false,
    isDrawing: false,
    lastPt: null,
    nextSampleSeq: 1,
  };

  // DOM refs
  const els = {
    writerId: document.getElementById('writerId'),
    splitSelect: document.getElementById('splitSelect'),
    modeSelect: document.getElementById('modeSelect'),
    difficultySelect: document.getElementById('difficultySelect'),
    newGameBtn: document.getElementById('newGameBtn'),
    boardTitle: document.getElementById('boardTitle'),
    boardSubtitle: document.getElementById('boardSubtitle'),
    progressText: document.getElementById('progressText'),
    mistakesText: document.getElementById('mistakesText'),
    collectedCount: document.getElementById('collectedCount'),
    sudokuGrid: document.getElementById('sudokuGrid'),
    classBalanceBars: document.getElementById('classBalanceBars'),
    bonusZeroBtn: document.getElementById('bonusZeroBtn'),
    cellPrompt: document.getElementById('cellPrompt'),
    labelStrategyHint: document.getElementById('labelStrategyHint'),
    guidedModeToggle: document.getElementById('guidedModeToggle'),
    keepWrongGuessToggle: document.getElementById('keepWrongGuessToggle'),
    drawCanvas: document.getElementById('drawCanvas'),
    previewCanvas: document.getElementById('previewCanvas'),
    canvasOverlayMsg: document.getElementById('canvasOverlayMsg'),
    strokeWidthSelect: document.getElementById('strokeWidthSelect'),
    clearCanvasBtn: document.getElementById('clearCanvasBtn'),
    digitPadPrompt: document.getElementById('digitPadPrompt'),
    digitButtons: document.getElementById('digitButtons'),
    guidedSubmitBtn: document.getElementById('guidedSubmitBtn'),
    statusBanner: document.getElementById('statusBanner'),
    filterTabs: document.getElementById('filterTabs'),
    reviewGallery: document.getElementById('reviewGallery'),
    exportFormatSelect: document.getElementById('exportFormatSelect'),
    exportServerBtn: document.getElementById('exportServerBtn'),
    exportZipBtn: document.getElementById('exportZipBtn'),
    clearSessionBtn: document.getElementById('clearSessionBtn'),
  };

  const drawCtx = els.drawCanvas.getContext('2d', { willReadFrequently: true });
  const previewCtx = els.previewCanvas.getContext('2d', { willReadFrequently: true });

  // ---------- Utility helpers ----------
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function allowedDigits(size) {
    return size === 10
      ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
      : [1, 2, 3, 4, 5, 6, 7, 8, 9];
  }

  function setStatus(msg, kind = '') {
    els.statusBanner.textContent = msg;
    els.statusBanner.className = 'status-banner' + (kind ? ` ${kind}` : '');
  }

  // ---------- Sudoku Generator & Solver (supports 9x9 and 10x10) ----------
  function generateSolvedGrid(size, boxRows, boxCols) {
    const digits = allowedDigits(size);
    const perm = shuffle([...digits]);
    const grid = Array.from({ length: size }, (_, r) =>
      Array.from({ length: size }, (_, c) => {
        const idx = (boxCols * (r % boxRows) + Math.floor(r / boxRows) + c) % size;
        return perm[idx];
      })
    );

    // Shuffle rows within each band
    for (let band = 0; band < size; band += boxRows) {
      const order = shuffle(Array.from({ length: boxRows }, (_, i) => band + i));
      const copy = order.map((r) => grid[r]);
      for (let i = 0; i < boxRows; i++) grid[band + i] = copy[i];
    }

    // Shuffle columns within each stack
    for (let stack = 0; stack < size; stack += boxCols) {
      const order = shuffle(Array.from({ length: boxCols }, (_, i) => stack + i));
      for (let r = 0; r < size; r++) {
        const vals = order.map((c) => grid[r][c]);
        for (let i = 0; i < boxCols; i++) grid[r][stack + i] = vals[i];
      }
    }

    // Shuffle bands
    const numBands = size / boxRows;
    const bandOrder = shuffle(Array.from({ length: numBands }, (_, i) => i));
    const banded = [];
    for (const b of bandOrder) {
      for (let i = 0; i < boxRows; i++) banded.push(grid[b * boxRows + i]);
    }

    // Shuffle stacks
    const numStacks = size / boxCols;
    const stackOrder = shuffle(Array.from({ length: numStacks }, (_, i) => i));
    const finalGrid = Array.from({ length: size }, (_, r) => {
      const row = [];
      for (const s of stackOrder) {
        for (let i = 0; i < boxCols; i++) row.push(banded[r][s * boxCols + i]);
      }
      return row;
    });

    return finalGrid;
  }

  function getCandidates(board, r, c, size, boxRows, boxCols, digits) {
    const used = new Set();
    for (let i = 0; i < size; i++) {
      if (board[r][i] !== EMPTY) used.add(board[r][i]);
      if (board[i][c] !== EMPTY) used.add(board[i][c]);
    }
    const br = Math.floor(r / boxRows) * boxRows;
    const bc = Math.floor(c / boxCols) * boxCols;
    for (let dr = 0; dr < boxRows; dr++) {
      for (let dc = 0; dc < boxCols; dc++) {
        const val = board[br + dr][bc + dc];
        if (val !== EMPTY) used.add(val);
      }
    }
    return digits.filter((d) => !used.has(d));
  }

  function countSolutions(board, size, boxRows, boxCols, digits, limit = 2, ops = { count: 0 }) {
    let bestCell = null;
    let bestCands = null;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (board[r][c] === EMPTY) {
          const cands = getCandidates(board, r, c, size, boxRows, boxCols, digits);
          if (cands.length === 0) return 0;
          if (!bestCands || cands.length < bestCands.length) {
            bestCell = [r, c];
            bestCands = cands;
            if (cands.length === 1) break;
          }
        }
      }
      if (bestCands && bestCands.length === 1) break;
    }

    if (!bestCell) return 1;

    let total = 0;
    const [br, bc] = bestCell;
    for (const d of bestCands) {
      ops.count++;
      if (ops.count > 25000) return limit; // safety cap for speed
      board[br][bc] = d;
      total += countSolutions(board, size, boxRows, boxCols, digits, limit - total, ops);
      board[br][bc] = EMPTY;
      if (total >= limit) return total;
    }
    return total;
  }

  function generatePuzzle(size, targetHoles) {
    const boxRows = size === 10 ? 2 : 3;
    const boxCols = size === 10 ? 5 : 3;
    const digits = allowedDigits(size);
    const solution = generateSolvedGrid(size, boxRows, boxCols);
    const puzzle = solution.map((row) => [...row]);

    const positions = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) positions.push([r, c]);
    }
    shuffle(positions);

    let removed = 0;
    const maxHoles = Math.min(targetHoles, size === 10 ? 64 : 58);

    for (const [r, c] of positions) {
      if (removed >= maxHoles) break;
      const backup = puzzle[r][c];
      puzzle[r][c] = EMPTY;

      const copy = puzzle.map((row) => [...row]);
      const sols = countSolutions(copy, size, boxRows, boxCols, digits, 2);
      if (sols === 1) {
        removed++;
      } else {
        puzzle[r][c] = backup;
      }
    }

    return { size, boxRows, boxCols, puzzle, solution };
  }

  // ---------- Game Setup & Rendering ----------
  function startNewGame() {
    const size = Number(els.modeSelect.value);
    const targetHoles = Number(els.difficultySelect.value);
    const generated = generatePuzzle(size, targetHoles);

    state.size = generated.size;
    state.boxRows = generated.boxRows;
    state.boxCols = generated.boxCols;
    state.puzzle = generated.puzzle;
    state.solution = generated.solution;
    state.board = generated.puzzle.map((r) => [...r]);
    state.cellImages = {};
    state.mistakes = 0;
    state.bonusZeroMode = false;

    els.boardTitle.textContent =
      size === 10 ? 'Deca-Sudoku 10×10 (0–9)' : 'Classic Sudoku 9×9 (1–9)';
    els.boardSubtitle.textContent =
      size === 10
        ? '2×5 boxes using all digits 0–9 for naturally balanced MNIST data.'
        : '3×3 boxes (1–9). Use "+ Bonus 0 Draw" anytime to keep class 0 balanced!';

    selectFirstEmptyCell();
    renderBoard();
    renderDigitButtons();
    updateStats();
    clearDrawingCanvas();
    setStatus('New unique-solution puzzle ready! Draw your first digit.');
  }

  function selectFirstEmptyCell() {
    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        if (state.board[r][c] === EMPTY) {
          state.selectedCell = { r, c };
          updatePromptUI();
          return;
        }
      }
    }
    state.selectedCell = null;
    updatePromptUI();
  }

  function renderBoard() {
    const { size, boxRows, boxCols, puzzle, board, selectedCell, cellImages } = state;
    els.sudokuGrid.innerHTML = '';
    els.sudokuGrid.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    els.sudokuGrid.style.gridTemplateRows = `repeat(${size}, 1fr)`;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'cell';
        cell.dataset.r = r;
        cell.dataset.c = c;

        if ((c + 1) % boxCols === 0 && c !== size - 1) cell.classList.add('box-right');
        if ((r + 1) % boxRows === 0 && r !== size - 1) cell.classList.add('box-bottom');

        const isGiven = puzzle[r][c] !== EMPTY;
        const val = board[r][c];
        const key = `${r},${c}`;

        if (isGiven) {
          cell.classList.add('given');
          cell.textContent = String(val);
        } else if (val !== EMPTY && cellImages[key]) {
          const img = document.createElement('img');
          img.src = cellImages[key];
          img.alt = `Handwritten ${val}`;
          img.className = 'handwritten-thumb';
          cell.appendChild(img);

          const badge = document.createElement('span');
          badge.className = 'cell-badge';
          badge.textContent = String(val);
          cell.appendChild(badge);
        } else if (val !== EMPTY) {
          cell.textContent = String(val);
        }

        if (selectedCell && !state.bonusZeroMode) {
          if (selectedCell.r === r && selectedCell.c === c) {
            cell.classList.add('selected');
          } else if (
            selectedCell.r === r ||
            selectedCell.c === c ||
            (Math.floor(selectedCell.r / boxRows) === Math.floor(r / boxRows) &&
              Math.floor(selectedCell.c / boxCols) === Math.floor(c / boxCols))
          ) {
            cell.classList.add('peer');
          }
        }

        cell.addEventListener('click', () => {
          if (puzzle[r][c] !== EMPTY) return;
          state.bonusZeroMode = false;
          state.selectedCell = { r, c };
          renderBoard();
          renderDigitButtons();
          updatePromptUI();
        });

        els.sudokuGrid.appendChild(cell);
      }
    }
  }

  function updatePromptUI() {
    const guided = els.guidedModeToggle.checked;

    if (state.bonusZeroMode) {
      els.cellPrompt.textContent = 'Bonus 0 Challenge — Draw digit 0';
      els.canvasOverlayMsg.classList.add('hidden');
      els.guidedSubmitBtn.classList.remove('hidden');
      els.guidedSubmitBtn.textContent = 'Submit Bonus 0 (Enter / Space)';
      els.digitPadPrompt.textContent = 'Or tap 0 below to save this sample:';
      return;
    }

    if (!state.selectedCell) {
      els.cellPrompt.textContent = 'Puzzle Complete! Start a New Puzzle or draw Bonus 0.';
      els.canvasOverlayMsg.textContent = 'Select an empty cell or click "+ Bonus 0 Draw"';
      els.canvasOverlayMsg.classList.remove('hidden');
      els.guidedSubmitBtn.classList.add('hidden');
      return;
    }

    els.canvasOverlayMsg.classList.add('hidden');
    const { r, c } = state.selectedCell;
    const alreadyFilled = state.board[r][c] !== EMPTY;

    if (guided) {
      const target = state.solution[r][c];
      els.cellPrompt.textContent = `Cell (R${r + 1}, C${c + 1}) — Draw digit: ${target}`;
      els.guidedSubmitBtn.classList.remove('hidden');
      els.guidedSubmitBtn.textContent = `Submit Target "${target}" (Enter / Space)`;
      els.digitPadPrompt.textContent = 'Guided Mode is active (target digit auto-verified):';
    } else {
      els.cellPrompt.textContent = alreadyFilled
        ? `Cell (R${r + 1}, C${c + 1}) [Filled: ${state.board[r][c]}] — Redraw to replace`
        : `Cell (R${r + 1}, C${c + 1}) — Draw your digit`;
      els.guidedSubmitBtn.classList.add('hidden');
      els.digitPadPrompt.innerHTML =
        'Tap the digit you drew to verify &amp; place (or press keys <code>0–9</code>):';
    }
  }

  function renderDigitButtons() {
    els.digitButtons.innerHTML = '';
    const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    for (const d of digits) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'digit-btn';
      btn.textContent = String(d);
      const disabledIn9x9 = state.size === 9 && d === 0 && !state.bonusZeroMode;
      btn.disabled = disabledIn9x9;
      btn.addEventListener('click', () => handleDigitCommit(d));
      els.digitButtons.appendChild(btn);
    }
  }

  function updateStats() {
    let totalEmpty = 0;
    let filledByUser = 0;
    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        if (state.puzzle[r][c] === EMPTY) {
          totalEmpty++;
          if (state.board[r][c] !== EMPTY) filledByUser++;
        }
      }
    }
    els.progressText.textContent = `${filledByUser}/${totalEmpty}`;
    els.mistakesText.textContent = String(state.mistakes);
    els.collectedCount.textContent = String(state.samples.length);
    renderBalanceBars();
    renderFilterTabs();
  }

  function renderBalanceBars() {
    const counts = Array(10).fill(0);
    for (const s of state.samples) counts[s.label]++;
    const minCount = Math.min(...counts);

    els.classBalanceBars.innerHTML = '';
    for (let d = 0; d <= 9; d++) {
      const div = document.createElement('div');
      div.className = 'bal-item' + (counts[d] === minCount ? ' low' : '');
      div.innerHTML = `<span class="bal-digit">${d}</span><span class="bal-count">${counts[d]}</span>`;
      els.classBalanceBars.appendChild(div);
    }
  }

  // ---------- Drawing Canvas & MNIST 28x28 Preprocessing ----------
  function pickStrokeWidth() {
    const val = els.strokeWidthSelect.value;
    if (val === 'random') {
      const choices = [12, 15, 18, 22, 25];
      return choices[Math.floor(Math.random() * choices.length)];
    }
    return Number(val);
  }

  function clearDrawingCanvas() {
    drawCtx.fillStyle = '#ffffff';
    drawCtx.fillRect(0, 0, 280, 280);
    state.hasInk = false;
    state.currentStrokeWidth = pickStrokeWidth();
    updatePreview28();
  }

  function getCanvasPos(e) {
    const rect = els.drawCanvas.getBoundingClientRect();
    const scaleX = els.drawCanvas.width / rect.width;
    const scaleY = els.drawCanvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function startStroke(e) {
    if (!state.selectedCell && !state.bonusZeroMode) return;
    e.preventDefault();
    els.drawCanvas.setPointerCapture(e.pointerId);
    state.isDrawing = true;
    const pt = getCanvasPos(e);
    state.lastPt = pt;

    drawCtx.fillStyle = '#000000';
    drawCtx.beginPath();
    drawCtx.arc(pt.x, pt.y, state.currentStrokeWidth / 2, 0, Math.PI * 2);
    drawCtx.fill();
    state.hasInk = true;
    updatePreview28();
  }

  function moveStroke(e) {
    if (!state.isDrawing) return;
    e.preventDefault();
    const pt = getCanvasPos(e);
    drawCtx.strokeStyle = '#000000';
    drawCtx.lineWidth = state.currentStrokeWidth;
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.beginPath();
    drawCtx.moveTo(state.lastPt.x, state.lastPt.y);
    drawCtx.lineTo(pt.x, pt.y);
    drawCtx.stroke();
    state.lastPt = pt;
    state.hasInk = true;
    updatePreview28();
  }

  function endStroke() {
    if (!state.isDrawing) return;
    state.isDrawing = false;
    state.lastPt = null;
    updatePreview28();
  }

  /**
   * Produces a 28x28 MNIST-normalized grayscale PNG (white digit on black background).
   * Fits bounding box proportionally into 20x20 and centers inside 28x28.
   */
  function extractDigitImages() {
    const w = 280;
    const h = 280;
    const imgData = drawCtx.getImageData(0, 0, w, h).data;

    let minX = w, minY = h, maxX = -1, maxY = -1;
    let inkPixels = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const gray = (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
        const ink = 255 - gray;
        if (ink > 25) {
          inkPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    if (maxX < 0 || inkPixels < 35 || Math.max(boxW, boxH) < 12) {
      return { valid: false };
    }

    // Create inverted offscreen canvas (white ink on black bg) for clean scaling
    const invCanvas = document.createElement('canvas');
    invCanvas.width = w;
    invCanvas.height = h;
    const invCtx = invCanvas.getContext('2d');
    const invData = invCtx.createImageData(w, h);
    for (let i = 0; i < imgData.length; i += 4) {
      const gray = Math.round((imgData[i] + imgData[i + 1] + imgData[i + 2]) / 3);
      const val = 255 - gray;
      invData.data[i] = val;
      invData.data[i + 1] = val;
      invData.data[i + 2] = val;
      invData.data[i + 3] = 255;
    }
    invCtx.putImageData(invData, 0, 0);

    // Draw scaled crop into 28x28 previewCanvas (target inner box = 20px)
    const targetBox = 20;
    const scale = targetBox / Math.max(boxW, boxH);
    const drawW = Math.max(1, boxW * scale);
    const drawH = Math.max(1, boxH * scale);
    const offsetX = (28 - drawW) / 2;
    const offsetY = (28 - drawH) / 2;

    previewCtx.fillStyle = '#000000';
    previewCtx.fillRect(0, 0, 28, 28);
    previewCtx.imageSmoothingEnabled = true;
    previewCtx.imageSmoothingQuality = 'high';
    previewCtx.drawImage(invCanvas, minX, minY, boxW, boxH, offsetX, offsetY, drawW, drawH);

    // Center by center-of-mass shift (clamped so nothing clips)
    const pData = previewCtx.getImageData(0, 0, 28, 28);
    let mass = 0, sumX = 0, sumY = 0;
    for (let y = 0; y < 28; y++) {
      for (let x = 0; x < 28; x++) {
        const v = pData.data[(y * 28 + x) * 4];
        if (v > 10) {
          mass += v;
          sumX += x * v;
          sumY += y * v;
        }
      }
    }

    if (mass > 0) {
      const cx = sumX / mass;
      const cy = sumY / mass;
      const shiftX = Math.max(-4, Math.min(4, Math.round(13.5 - cx)));
      const shiftY = Math.max(-4, Math.min(4, Math.round(13.5 - cy)));
      if (shiftX !== 0 || shiftY !== 0) {
        const temp = document.createElement('canvas');
        temp.width = 28;
        temp.height = 28;
        temp.getContext('2d').drawImage(els.previewCanvas, 0, 0);
        previewCtx.fillStyle = '#000000';
        previewCtx.fillRect(0, 0, 28, 28);
        previewCtx.drawImage(temp, shiftX, shiftY);
      }
    }

    return {
      valid: true,
      mnist28: els.previewCanvas.toDataURL('image/png'),
      raw280: els.drawCanvas.toDataURL('image/png'),
    };
  }

  function updatePreview28() {
    const res = extractDigitImages();
    if (!res.valid) {
      previewCtx.fillStyle = '#000000';
      previewCtx.fillRect(0, 0, 28, 28);
    }
  }

  // ---------- Commit & Label Verification ----------
  function handleDigitCommit(chosenDigit) {
    if (state.bonusZeroMode) {
      if (chosenDigit !== 0) {
        setStatus('Bonus 0 mode expects digit 0. Tap 0 or click a Sudoku cell.', 'warn');
        return;
      }
      commitSample({ label: 0, targetDigit: 0, isSudokuCorrect: true, source: 'bonus_zero' });
      return;
    }

    if (!state.selectedCell) {
      setStatus('Select an empty Sudoku cell first.', 'warn');
      return;
    }
    if (state.size === 9 && chosenDigit === 0) {
      setStatus('Classic 9×9 Sudoku uses digits 1–9. Use "+ Bonus 0 Draw" for 0.', 'warn');
      return;
    }

    const extracted = extractDigitImages();
    if (!extracted.valid) {
      setStatus('Stroke is too small or empty — draw the digit clearly first!', 'err');
      return;
    }

    const { r, c } = state.selectedCell;
    const expected = state.solution[r][c];
    const isMatch = chosenDigit === expected;
    const cellEl = els.sudokuGrid.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);

    if (isMatch) {
      state.board[r][c] = chosenDigit;
      state.cellImages[`${r},${c}`] = extracted.mnist28;
      addSample({
        label: chosenDigit,
        targetDigit: expected,
        isSudokuCorrect: true,
        source: els.guidedModeToggle.checked ? 'sudoku_guided' : 'sudoku_solve',
        cell: `R${r + 1}C${c + 1}`,
        mnist28: extracted.mnist28,
        raw280: extracted.raw280,
      });

      renderBoard();
      const updatedCell = els.sudokuGrid.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
      if (updatedCell) updatedCell.classList.add('flash-success');

      clearDrawingCanvas();
      advanceToNextEmptyCell(r, c);
      updateStats();

      if (isPuzzleSolved()) {
        setStatus(`Puzzle solved! You collected ${state.samples.length} staged digits. Start a New Puzzle or Export below!`, 'ok');
      } else {
        setStatus(`Verified "${chosenDigit}" saved and placed at R${r + 1}C${c + 1}!`, 'ok');
      }
    } else {
      state.mistakes++;
      if (cellEl) {
        cellEl.classList.remove('flash-error');
        void cellEl.offsetWidth;
        cellEl.classList.add('flash-error');
      }

      if (els.keepWrongGuessToggle.checked) {
        addSample({
          label: chosenDigit,
          targetDigit: expected,
          isSudokuCorrect: false,
          source: 'sudoku_wrong_guess',
          cell: `R${r + 1}C${c + 1}`,
          mnist28: extracted.mnist28,
          raw280: extracted.raw280,
        });
        setStatus(
          `Not "${chosenDigit}" for R${r + 1}C${c + 1} (Sudoku mistake), but your clean "${chosenDigit}" drawing was saved under label ${chosenDigit}.`,
          'warn'
        );
      } else {
        setStatus(
          `Not "${chosenDigit}" for R${r + 1}C${c + 1}! Drawing discarded to keep strict Sudoku-verified labels.`,
          'err'
        );
      }
      clearDrawingCanvas();
      updateStats();
    }
  }

  function commitSample({ label, targetDigit, isSudokuCorrect, source }) {
    const extracted = extractDigitImages();
    if (!extracted.valid) {
      setStatus('Stroke is too small or empty — draw the digit clearly first!', 'err');
      return;
    }
    addSample({
      label,
      targetDigit,
      isSudokuCorrect,
      source,
      cell: 'bonus',
      mnist28: extracted.mnist28,
      raw280: extracted.raw280,
    });
    clearDrawingCanvas();
    updateStats();
    setStatus(`Saved verified "${label}" (${source})! Draw another or click a Sudoku cell.`, 'ok');
  }

  function addSample(item) {
    const writer = (els.writerId.value || 'writer_1').trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'writer_1';
    state.samples.push({
      id: state.nextSampleSeq++,
      label: item.label,
      targetDigit: item.targetDigit,
      isSudokuCorrect: item.isSudokuCorrect,
      source: item.source,
      cell: item.cell,
      writerId: writer,
      split: els.splitSelect.value,
      mode: state.size === 10 ? '10x10' : '9x9',
      strokeWidth: state.currentStrokeWidth,
      timestamp: new Date().toISOString(),
      mnist28: item.mnist28,
      raw280: item.raw280,
    });
    renderGallery();
  }

  function advanceToNextEmptyCell(fromR, fromC) {
    const { size, board } = state;
    const startIdx = fromR * size + fromC + 1;
    for (let offset = 0; offset < size * size; offset++) {
      const idx = (startIdx + offset) % (size * size);
      const r = Math.floor(idx / size);
      const c = idx % size;
      if (board[r][c] === EMPTY) {
        state.selectedCell = { r, c };
        renderBoard();
        updatePromptUI();
        return;
      }
    }
    state.selectedCell = null;
    renderBoard();
    updatePromptUI();
  }

  function isPuzzleSolved() {
    for (let r = 0; r < state.size; r++) {
      for (let c = 0; c < state.size; c++) {
        if (state.board[r][c] === EMPTY) return false;
      }
    }
    return true;
  }

  // ---------- Review Gallery ----------
  function renderFilterTabs() {
    const counts = { all: state.samples.length };
    for (let d = 0; d <= 9; d++) counts[d] = 0;
    for (const s of state.samples) counts[s.label]++;

    els.filterTabs.innerHTML = '';
    const keys = ['all', 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    for (const k of keys) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-tab' + (String(state.filterDigit) === String(k) ? ' active' : '');
      btn.textContent = k === 'all' ? `All (${counts.all})` : `${k} (${counts[k]})`;
      btn.addEventListener('click', () => {
        state.filterDigit = k;
        renderFilterTabs();
        renderGallery();
      });
      els.filterTabs.appendChild(btn);
    }
  }

  function renderGallery() {
    const list =
      state.filterDigit === 'all'
        ? state.samples
        : state.samples.filter((s) => s.label === Number(state.filterDigit));

    if (list.length === 0) {
      els.reviewGallery.innerHTML =
        '<div class="empty-gallery">No digits in this view yet. Draw & confirm digits above!</div>';
      return;
    }

    els.reviewGallery.innerHTML = '';
    // Show newest first
    for (let i = list.length - 1; i >= 0; i--) {
      const s = list[i];
      const card = document.createElement('div');
      card.className = 'sample-card' + (!s.isSudokuCorrect ? ' from-wrong' : '');

      const img = document.createElement('img');
      img.src = s.mnist28;
      img.alt = `Digit ${s.label}`;
      card.appendChild(img);

      const meta = document.createElement('div');
      meta.className = 'sample-meta';

      const sel = document.createElement('select');
      sel.title = 'Relabel digit';
      for (let d = 0; d <= 9; d++) {
        const opt = document.createElement('option');
        opt.value = d;
        opt.textContent = `Label: ${d}`;
        if (d === s.label) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        s.label = Number(sel.value);
        updateStats();
        renderGallery();
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'sample-del';
      del.title = 'Delete sample';
      del.innerHTML = '&times;';
      del.addEventListener('click', () => {
        const idx = state.samples.findIndex((item) => item.id === s.id);
        if (idx !== -1) state.samples.splice(idx, 1);
        updateStats();
        renderGallery();
      });

      meta.appendChild(sel);
      meta.appendChild(del);
      card.appendChild(meta);

      const tag = document.createElement('div');
      tag.className = 'sample-tag';
      tag.textContent = `${s.writerId} · ${s.isSudokuCorrect ? s.cell : 'wrong-guess'}`;
      card.appendChild(tag);

      els.reviewGallery.appendChild(card);
    }
  }

  // ---------- Export: Server & Browser ZIP ----------
  function buildMetadataCsv(samples) {
    const header = 'id,filename,label,target_digit,is_sudoku_correct,source,cell,writer_id,split,mode,stroke_width,timestamp';
    const rows = samples.map((s) => {
      const fname = `${s.writerId}_${s.split}_id${String(s.id).padStart(4, '0')}.png`;
      return [
        s.id,
        fname,
        s.label,
        s.targetDigit,
        s.isSudokuCorrect,
        s.source,
        s.cell,
        s.writerId,
        s.split,
        s.mode,
        s.strokeWidth,
        s.timestamp,
      ].join(',');
    });
    return [header, ...rows].join('\n') + '\n';
  }

  async function exportToServer() {
    if (state.samples.length === 0) {
      setStatus('Nothing to export yet — collect a few digits first!', 'warn');
      return;
    }

    const format = els.exportFormatSelect.value;
    els.exportServerBtn.disabled = true;
    els.exportServerBtn.textContent = 'Saving...';

    try {
      const resp = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          format,
          samples: state.samples,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      setStatus(
        `Saved ${data.saved_count} images into "${data.output_dir}"! (${data.summary})`,
        'ok'
      );
    } catch (err) {
      setStatus(
        'Local server not detected (run "python3 server.py") — use "Download .ZIP" instead!',
        'warn'
      );
    } finally {
      els.exportServerBtn.disabled = false;
      els.exportServerBtn.textContent = 'Save to Dataset Folder';
    }
  }

  // Minimal zero-dependency ZIP builder (Store method)
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function dataUrlToBytes(dataUrl) {
    const b64 = dataUrl.split(',')[1];
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function buildZipBlob(files) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const f of files) {
      const nameBytes = encoder.encode(f.path);
      const data = f.bytes;
      const crc = crc32(data);

      const localHeader = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(localHeader);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true); // store
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(localHeader, 30).set(nameBytes);

      localParts.push(localHeader, data);

      const centralHeader = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(centralHeader);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(centralHeader, 46).set(nameBytes);

      centralParts.push(centralHeader);
      offset += 30 + nameBytes.length + data.length;
    }

    const centralSize = centralParts.reduce((acc, buf) => acc + buf.byteLength, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
  }

  function exportAsZip() {
    if (state.samples.length === 0) {
      setStatus('Nothing to download yet — collect a few digits first!', 'warn');
      return;
    }

    const format = els.exportFormatSelect.value;
    const files = [];
    const encoder = new TextEncoder();

    for (const s of state.samples) {
      const fname = `${s.writerId}_${s.split}_id${String(s.id).padStart(4, '0')}.png`;
      if (format === 'mnist28') {
        files.push({
          path: `dataset_sudoku/${s.label}/${fname}`,
          bytes: dataUrlToBytes(s.mnist28),
        });
      } else if (format === 'raw280') {
        files.push({
          path: `dataset_sudoku/${s.label}/${fname}`,
          bytes: dataUrlToBytes(s.raw280),
        });
      } else {
        files.push({
          path: `dataset_sudoku/mnist_28x28/${s.label}/${fname}`,
          bytes: dataUrlToBytes(s.mnist28),
        });
        files.push({
          path: `dataset_sudoku/raw_280x280/${s.label}/${fname}`,
          bytes: dataUrlToBytes(s.raw280),
        });
      }
    }

    files.push({
      path: 'dataset_sudoku/metadata.csv',
      bytes: encoder.encode(buildMetadataCsv(state.samples)),
    });

    const blob = buildZipBlob(files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dataset_sudoku_${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);

    setStatus(`Downloaded ZIP with ${state.samples.length} verified samples in 0/..9/ structure!`, 'ok');
  }

  // ---------- Event Wiring ----------
  els.drawCanvas.addEventListener('pointerdown', startStroke);
  els.drawCanvas.addEventListener('pointermove', moveStroke);
  window.addEventListener('pointerup', endStroke);
  window.addEventListener('pointercancel', endStroke);

  els.clearCanvasBtn.addEventListener('click', clearDrawingCanvas);
  els.strokeWidthSelect.addEventListener('change', () => {
    state.currentStrokeWidth = pickStrokeWidth();
  });

  els.newGameBtn.addEventListener('click', startNewGame);
  els.modeSelect.addEventListener('change', startNewGame);
  els.difficultySelect.addEventListener('change', startNewGame);

  els.guidedModeToggle.addEventListener('change', updatePromptUI);

  els.bonusZeroBtn.addEventListener('click', () => {
    state.bonusZeroMode = true;
    renderBoard();
    renderDigitButtons();
    updatePromptUI();
    clearDrawingCanvas();
    setStatus('Bonus 0 mode active: draw a 0 and tap 0 (or press Enter) to add to class 0.');
  });

  els.guidedSubmitBtn.addEventListener('click', () => {
    if (state.bonusZeroMode) {
      handleDigitCommit(0);
    } else if (state.selectedCell && els.guidedModeToggle.checked) {
      const { r, c } = state.selectedCell;
      handleDigitCommit(state.solution[r][c]);
    }
  });

  els.exportServerBtn.addEventListener('click', exportToServer);
  els.exportZipBtn.addEventListener('click', exportAsZip);

  els.clearSessionBtn.addEventListener('click', () => {
    if (state.samples.length === 0) return;
    if (!confirm(`Discard all ${state.samples.length} staged samples?`)) return;
    state.samples = [];
    state.cellImages = {};
    state.board = state.puzzle.map((r) => [...r]);
    renderBoard();
    updateStats();
    renderGallery();
    setStatus('Cleared all staged samples.');
  });

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') {
      clearDrawingCanvas();
      return;
    }
    if (e.key >= '0' && e.key <= '9') {
      handleDigitCommit(Number(e.key));
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && (state.bonusZeroMode || els.guidedModeToggle.checked)) {
      e.preventDefault();
      els.guidedSubmitBtn.click();
    }
  });

  // Boot
  startNewGame();
  renderGallery();
})();
