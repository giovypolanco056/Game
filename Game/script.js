// ============================================================
// CONECTA 4 ONLINE - Vanilla JS + PeerJS (P2P, sin servidor)
// ============================================================

const ROWS = 6;
const COLS = 7;

// Estado del juego
let board = [];               // board[row][col] = 0 (vacío), 1 (host/rojo), 2 (cliente/amarillo)
let currentPlayer = 1;        // de quién es el turno (1 o 2)
let myPlayerNumber = null;    // 1 si soy host, 2 si soy cliente
let gameOver = false;

// PeerJS
let peer = null;
let conn = null;
let isHost = false;

// ---------- ELEMENTOS DOM ----------
const lobbyScreen = document.getElementById('lobby');
const gameScreen = document.getElementById('gameScreen');

const myIdInput = document.getElementById('myIdInput');
const copyIdBtn = document.getElementById('copyIdBtn');
const friendIdInput = document.getElementById('friendIdInput');
const connectBtn = document.getElementById('connectBtn');
const statusMsg = document.getElementById('statusMsg');

const boardEl = document.getElementById('board');
const turnIndicator = document.getElementById('turnIndicator');
const resultBanner = document.getElementById('resultBanner');
const resultText = document.getElementById('resultText');
const restartBtn = document.getElementById('restartBtn');

// ============================================================
// INICIALIZACIÓN DE PEERJS
// ============================================================

function initPeer() {
  peer = new Peer(); // usa el servidor público por defecto de PeerJS

  peer.on('open', (id) => {
    myIdInput.value = id;
    setStatus('Esperando que alguien se conecte, o conéctate tú a un amigo...', '');
  });

  peer.on('connection', (incomingConn) => {
    // Soy el HOST: alguien se conectó a mí
    if (conn) {
      // Ya hay una conexión activa, rechazamos cortésmente
      incomingConn.close();
      return;
    }
    isHost = true;
    myPlayerNumber = 1;
    conn = incomingConn;
    setupConnectionEvents();
    setStatus('¡Jugador conectado!', 'success');
  });

  peer.on('error', (err) => {
    console.error('Error de PeerJS:', err);
    setStatus('Error de conexión: ' + err.type, 'error');
  });
}

// ============================================================
// CONECTARSE A UN AMIGO (modo cliente)
// ============================================================

connectBtn.addEventListener('click', () => {
  const friendId = friendIdInput.value.trim();
  if (!friendId) {
    setStatus('Por favor ingresa un ID válido.', 'error');
    return;
  }
  if (!peer) {
    setStatus('Aún se está inicializando la conexión, espera un momento.', 'error');
    return;
  }

  isHost = false;
  myPlayerNumber = 2;
  setStatus('Conectando...', '');

  conn = peer.connect(friendId, { reliable: true });
  setupConnectionEvents();
});

copyIdBtn.addEventListener('click', () => {
  myIdInput.select();
  navigator.clipboard.writeText(myIdInput.value).then(() => {
    setStatus('ID copiado al portapapeles.', 'success');
  }).catch(() => {
    document.execCommand('copy');
  });
});

// ============================================================
// EVENTOS DE LA CONEXIÓN P2P
// ============================================================

function setupConnectionEvents() {
  conn.on('open', () => {
    setStatus('¡Conexión establecida!', 'success');
    startGame();
  });

  conn.on('data', (data) => {
    handleIncomingData(data);
  });

  conn.on('close', () => {
    handleDisconnection();
  });

  conn.on('error', (err) => {
    console.error('Error en la conexión:', err);
    setStatus('Error en la conexión P2P.', 'error');
  });
}

function handleIncomingData(data) {
  if (!data || !data.type) return;

  switch (data.type) {
    case 'move':
      applyMove(data.column, getOpponentNumber());
      break;
    case 'restart':
      resetBoardState();
      renderBoard();
      updateTurnIndicator();
      hideResultBanner();
      break;
  }
}

function handleDisconnection() {
  alert('El otro jugador se ha desconectado. Volviendo al lobby.');
  conn = null;
  peer.destroy();
  // Reiniciar todo el estado y volver al lobby
  myPlayerNumber = null;
  isHost = false;
  gameScreen.classList.add('hidden');
  lobbyScreen.classList.remove('hidden');
  myIdInput.value = 'Generando...';
  friendIdInput.value = '';
  setStatus('', '');
  initPeer();
}

function getOpponentNumber() {
  return myPlayerNumber === 1 ? 2 : 1;
}

function setStatus(msg, type) {
  statusMsg.textContent = msg;
  statusMsg.className = 'status' + (type ? ' ' + type : '');
}

// ============================================================
// INICIO DEL JUEGO
// ============================================================

function startGame() {
  lobbyScreen.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  resetBoardState();
  renderBoard();
  updateTurnIndicator();
  hideResultBanner();
}

function resetBoardState() {
  board = Array.from({ length: ROWS }, () => Array(COLS).fill(0));
  currentPlayer = 1; // el host (jugador 1 / rojo) siempre empieza
  gameOver = false;
}

// ============================================================
// RENDERIZADO DEL TABLERO
// ============================================================

function renderBoard() {
  boardEl.innerHTML = '';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = document.createElement('div');
      cell.classList.add('cell');
      const value = board[r][c];
      if (value === 1) cell.classList.add('p1');
      if (value === 2) cell.classList.add('p2');
      cell.dataset.row = r;
      cell.dataset.col = c;
      cell.addEventListener('click', () => onCellClick(c));
      boardEl.appendChild(cell);
    }
  }
  updateBoardInteractivity();
}

function updateBoardInteractivity() {
  const isMyTurn = currentPlayer === myPlayerNumber && !gameOver;
  boardEl.classList.toggle('disabled', !isMyTurn);
}

function updateTurnIndicator() {
  if (gameOver) return;
  const isMyTurn = currentPlayer === myPlayerNumber;
  const dotClass = currentPlayer === 1 ? 'p1' : 'p2';
  const label = isMyTurn ? 'Tu turno' : 'Turno del oponente';
  turnIndicator.innerHTML = `<span class="turn-dot ${dotClass}"></span> ${label}`;
}

// ============================================================
// CLICK EN UNA COLUMNA
// ============================================================

function onCellClick(col) {
  if (gameOver) return;
  if (currentPlayer !== myPlayerNumber) return; // no es mi turno, ignorar

  const row = getLowestEmptyRow(col);
  if (row === -1) return; // columna llena

  // Aplicar el movimiento localmente
  applyMove(col, myPlayerNumber);

  // Enviar el movimiento al oponente
  if (conn && conn.open) {
    conn.send({ type: 'move', column: col });
  }
}

function getLowestEmptyRow(col) {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

// ============================================================
// APLICAR UN MOVIMIENTO (local o remoto)
// ============================================================

function applyMove(col, player) {
  const row = getLowestEmptyRow(col);
  if (row === -1 || gameOver) return;

  board[row][col] = player;
  renderBoard();

  const winningCells = checkWin(row, col, player);
  if (winningCells) {
    gameOver = true;
    highlightWinningCells(winningCells);
    showResult(player === myPlayerNumber ? '¡Ganaste! 🎉' : 'Perdiste. El oponente ganó.');
    return;
  }

  if (isBoardFull()) {
    gameOver = true;
    showResult('¡Empate! El tablero está lleno.');
    return;
  }

  // Cambiar turno
  currentPlayer = player === 1 ? 2 : 1;
  updateTurnIndicator();
  updateBoardInteractivity();
}

function isBoardFull() {
  return board[0].every(cell => cell !== 0);
}

// ============================================================
// VERIFICACIÓN DE VICTORIA (eficiente: solo revisa desde la última ficha)
// ============================================================

function checkWin(row, col, player) {
  const directions = [
    { dr: 0, dc: 1 },   // horizontal
    { dr: 1, dc: 0 },   // vertical
    { dr: 1, dc: 1 },   // diagonal \
    { dr: 1, dc: -1 },  // diagonal /
  ];

  for (const { dr, dc } of directions) {
    const cells = [[row, col]];

    // Hacia adelante
    let r = row + dr, c = col + dc;
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === player) {
      cells.push([r, c]);
      r += dr;
      c += dc;
    }

    // Hacia atrás
    r = row - dr; c = col - dc;
    while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r][c] === player) {
      cells.push([r, c]);
      r -= dr;
      c -= dc;
    }

    if (cells.length >= 4) return cells;
  }

  return null;
}

function highlightWinningCells(cells) {
  for (const [r, c] of cells) {
    const cellEl = boardEl.querySelector(`[data-row="${r}"][data-col="${c}"]`);
    if (cellEl) cellEl.classList.add('winning');
  }
}

// ============================================================
// RESULTADO Y REINICIO
// ============================================================

function showResult(message) {
  resultText.textContent = message;
  resultBanner.classList.remove('hidden');
  turnIndicator.textContent = 'Partida finalizada';
}

function hideResultBanner() {
  resultBanner.classList.add('hidden');
}

restartBtn.addEventListener('click', () => {
  resetBoardState();
  renderBoard();
  updateTurnIndicator();
  hideResultBanner();

  if (conn && conn.open) {
    conn.send({ type: 'restart' });
  }
});

// ============================================================
// ARRANQUE
// ============================================================

initPeer();
