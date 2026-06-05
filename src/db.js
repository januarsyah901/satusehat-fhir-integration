const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, '..', 'database.json');

// Default initial database state
const getDefaultState = () => {
  return {
    accessToken: "",
    tokenExpires: null,
    patientIhs: "",
    practitionerIhs: "",
    locationId: "",
    encounterId: "",
    logs: []
  };
};

// Read from database
function readDb() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      const defaultState = getDefaultState();
      writeDb(defaultState);
      return defaultState;
    }
    const data = fs.readFileSync(DB_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading database file, resetting to defaults:', error.message);
    const defaultState = getDefaultState();
    writeDb(defaultState);
    return defaultState;
  }
}

// Write to database
function writeDb(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.error('Error writing to database file:', error.message);
  }
}

const db = {
  getState: () => {
    return readDb();
  },
  
  updateState: (updates) => {
    const currentState = readDb();
    const updatedState = { ...currentState, ...updates };
    writeDb(updatedState);
    return updatedState;
  },
  
  addLog: (action, type, requestPayload, responsePayload, status, error = null) => {
    const currentState = readDb();
    const timestamp = new Date().toISOString();
    
    const newLog = {
      timestamp,
      action,
      type, // 'request' | 'response' | 'error' | 'info'
      requestPayload: requestPayload ? (typeof requestPayload === 'object' ? requestPayload : JSON.parse(requestPayload)) : null,
      responsePayload: responsePayload ? (typeof responsePayload === 'object' ? responsePayload : JSON.parse(responsePayload)) : null,
      status,
      error: error || null
    };

    // Prepend new log to array
    currentState.logs = [newLog, ...currentState.logs];
    writeDb(currentState);
    return newLog;
  },

  resetState: () => {
    const defaultState = getDefaultState();
    writeDb(defaultState);
    return defaultState;
  }
};

module.exports = db;
