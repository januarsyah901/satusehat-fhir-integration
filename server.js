const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// State storage to persist data across API sequence calls
let sessionState = {
  mockMode: process.env.MOCK_MODE === 'true',
  clientId: process.env.SATUSEHAT_CLIENT_ID || '',
  clientSecret: process.env.SATUSEHAT_CLIENT_SECRET || '',
  orgId: process.env.SATUSEHAT_ORG_ID || '10000004',
  authUrl: process.env.SATUSEHAT_AUTH_URL || 'https://api-satusehat-stg.dto.kemkes.go.id/oauth2/v1',
  fhirUrl: process.env.SATUSEHAT_FHIR_URL || 'https://api-satusehat-stg.dto.kemkes.go.id/fhir-r4/v1',
  accessToken: '',
  tokenExpires: null,
  patientNik: '100000000000001',
  patientIhs: '',
  patientData: null,
  practitionerNik: '100000000000002',
  practitionerIhs: '',
  practitionerData: null,
  locationId: '',
  locationData: null,
  encounterId: '',
  encounterData: null,
  logs: []
};

// Helper function to log events
function addLog(action, type, requestPayload, responsePayload, status, error = null) {
  const timestamp = new Date().toISOString();
  sessionState.logs.unshift({
    timestamp,
    action,
    type, // 'request' | 'info' | 'error'
    requestPayload: requestPayload ? JSON.stringify(requestPayload, null, 2) : null,
    responsePayload: responsePayload ? JSON.stringify(responsePayload, null, 2) : null,
    status,
    error: error || null
  });
}

// 1. Get State
app.get('/api/state', (req, res) => {
  res.json({
    mockMode: sessionState.mockMode,
    clientId: sessionState.clientId ? '***' + sessionState.clientId.slice(-4) : '',
    orgId: sessionState.orgId,
    patientNik: sessionState.patientNik,
    patientIhs: sessionState.patientIhs,
    practitionerNik: sessionState.practitionerNik,
    practitionerIhs: sessionState.practitionerIhs,
    locationId: sessionState.locationId,
    encounterId: sessionState.encounterId,
    hasToken: !!sessionState.accessToken,
    logs: sessionState.logs.slice(0, 20) // send top 20 logs
  });
});

// 2. Configure Credentials / Mode
app.post('/api/config', (req, res) => {
  const { clientId, clientSecret, orgId, mockMode } = req.body;
  
  if (mockMode !== undefined) sessionState.mockMode = !!mockMode;
  if (orgId !== undefined) sessionState.orgId = orgId;
  if (clientId !== undefined) sessionState.clientId = clientId;
  if (clientSecret !== undefined) sessionState.clientSecret = clientSecret;
  
  // Clear existing session data when settings change
  sessionState.accessToken = '';
  sessionState.patientIhs = '';
  sessionState.practitionerIhs = '';
  sessionState.locationId = '';
  sessionState.encounterId = '';
  
  addLog('Update Config', 'info', null, { mockMode: sessionState.mockMode, orgId: sessionState.orgId }, 200);
  res.json({ success: true, message: 'Configuration updated successfully.', mockMode: sessionState.mockMode });
});

// 3. Reset Session
app.post('/api/reset', (req, res) => {
  sessionState.accessToken = '';
  sessionState.patientIhs = '';
  sessionState.practitionerIhs = '';
  sessionState.locationId = '';
  sessionState.encounterId = '';
  sessionState.logs = [];
  addLog('Reset Session', 'info', null, null, 200);
  res.json({ success: true, message: 'Session data reset.' });
});

// Step 1: Authentication (Get Access Token)
app.post('/api/auth', async (req, res) => {
  const reqBody = {
    grant_type: 'client_credentials',
    client_id: sessionState.clientId,
    client_secret: sessionState.clientSecret
  };

  addLog('1. OAuth2 Authenticate', 'request', reqBody, null, 'pending');

  if (sessionState.mockMode) {
    // Simulated Authentication
    sessionState.accessToken = 'mock_jwt_token_satusehat_sandbox_example_' + Math.random().toString(36).substring(2, 15);
    const mockResponse = {
      access_token: sessionState.accessToken,
      token_type: 'BearerToken',
      expires_in: '3600',
      scope: 'patient/* practitioner/* encounter/* location/*',
      issued_at: new Date().toISOString()
    };
    addLog('1. OAuth2 Authenticate', 'response', reqBody, mockResponse, 200);
    return res.json(mockResponse);
  }

  // Real Integration with SATUSEHAT STG
  try {
    const params = new URLSearchParams();
    params.append('client_id', sessionState.clientId);
    params.append('client_secret', sessionState.clientSecret);
    
    const response = await axios.post(`${sessionState.authUrl}/accesstoken`, params, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });

    sessionState.accessToken = response.data.access_token;
    addLog('1. OAuth2 Authenticate', 'response', reqBody, response.data, 200);
    res.json(response.data);
  } catch (error) {
    const status = error.response ? error.response.status : 500;
    const errorData = error.response ? error.response.data : error.message;
    addLog('1. OAuth2 Authenticate', 'error', reqBody, errorData, status, error.message);
    res.status(status).json({
      error: 'Authentication failed',
      details: errorData
    });
  }
});

// Step 2a: Get Patient IHS Number by NIK
app.get('/api/patient', async (req, res) => {
  const nik = req.query.nik || sessionState.patientNik;
  const url = `${sessionState.fhirUrl}/Patient?identifier=https://fhir.kemkes.go.id/id/nik|${nik}`;
  
  addLog('2a. Fetch Patient (NIK: ' + nik + ')', 'request', { url }, null, 'pending');

  if (sessionState.mockMode) {
    // Simulated Patient Search
    const mockResponse = {
      resourceType: 'Bundle',
      type: 'searchset',
      total: 1,
      entry: [
        {
          fullUrl: `${sessionState.fhirUrl}/Patient/100000000000001`,
          resource: {
            resourceType: 'Patient',
            id: '100000000000001',
            active: true,
            name: [
              {
                use: 'official',
                text: 'Pasien Dummy SATUSEHAT'
              }
            ],
            gender: 'male',
            birthDate: '1995-08-17',
            identifier: [
              {
                system: 'https://fhir.kemkes.go.id/id/nik',
                value: nik
              }
            ]
          }
        }
      ]
    };
    sessionState.patientIhs = '100000000000001';
    sessionState.patientData = mockResponse;
    addLog('2a. Fetch Patient (NIK: ' + nik + ')', 'response', { url }, mockResponse, 200);
    return res.json(mockResponse);
  }

  // Real Integration
  if (!sessionState.accessToken) {
    addLog('2a. Fetch Patient (NIK: ' + nik + ')', 'error', { url }, { error: 'Unauthorized: No token' }, 401);
    return res.status(401).json({ error: 'OAuth2 Token missing. Please run Step 1 first.' });
  }

  try {
    const response = await axios.get(url, {
      headers: {
        'Authorization': `Bearer ${sessionState.accessToken}`
      }
    });

    const bundle = response.data;
    if (bundle.entry && bundle.entry.length > 0) {
      sessionState.patientIhs = bundle.entry[0].resource.id;
      sessionState.patientData = bundle;
      addLog('2a. Fetch Patient (NIK: ' + nik + ')', 'response', { url }, bundle, 200);
      res.json(bundle);
    } else {
      addLog('2a. Fetch Patient (NIK: ' + nik + ')', 'error', { url }, bundle, 404, 'Patient not found');
      res.status(404).json({ error: 'Patient with specified NIK not found in SATUSEHAT database', details: bundle });
    }
  } catch (error) {
    const status = error.response ? error.response.status : 500;
    const errorData = error.response ? error.response.data : error.message;
    addLog('2a. Fetch Patient (NIK: ' + nik + ')', 'error', { url }, errorData, status, error.message);
    res.status(status).json({
      error: 'Failed to retrieve Patient data',
      details: errorData
    });
  }
});

// Step 2b: Get Practitioner IHS Number by NIK
app.get('/api/practitioner', async (req, res) => {
  const nik = req.query.nik || sessionState.practitionerNik;
  const url = `${sessionState.fhirUrl}/Practitioner?identifier=https://fhir.kemkes.go.id/id/nik|${nik}`;

  addLog('2b. Fetch Practitioner (NIK: ' + nik + ')', 'request', { url }, null, 'pending');

  if (sessionState.mockMode) {
    // Simulated Practitioner Search
    const mockResponse = {
      resourceType: 'Bundle',
      type: 'searchset',
      total: 1,
      entry: [
        {
          fullUrl: `${sessionState.fhirUrl}/Practitioner/100000000000002`,
          resource: {
            resourceType: 'Practitioner',
            id: '100000000000002',
            active: true,
            name: [
              {
                use: 'official',
                text: 'dr. Budi Setiawan (Dummy Practitioner)'
              }
            ],
            gender: 'male',
            identifier: [
              {
                system: 'https://fhir.kemkes.go.id/id/nik',
                value: nik
              }
            ]
          }
        }
      ]
    };
    sessionState.practitionerIhs = '100000000000002';
    sessionState.practitionerData = mockResponse;
    addLog('2b. Fetch Practitioner (NIK: ' + nik + ')', 'response', { url }, mockResponse, 200);
    return res.json(mockResponse);
  }

  // Real Integration
  if (!sessionState.accessToken) {
    addLog('2b. Fetch Practitioner (NIK: ' + nik + ')', 'error', { url }, { error: 'Unauthorized: No token' }, 401);
    return res.status(401).json({ error: 'OAuth2 Token missing. Please run Step 1 first.' });
  }

  try {
    const response = await axios.get(url, {
      headers: {
        'Authorization': `Bearer ${sessionState.accessToken}`
      }
    });

    const bundle = response.data;
    if (bundle.entry && bundle.entry.length > 0) {
      sessionState.practitionerIhs = bundle.entry[0].resource.id;
      sessionState.practitionerData = bundle;
      addLog('2b. Fetch Practitioner (NIK: ' + nik + ')', 'response', { url }, bundle, 200);
      res.json(bundle);
    } else {
      addLog('2b. Fetch Practitioner (NIK: ' + nik + ')', 'error', { url }, bundle, 404, 'Practitioner not found');
      res.status(404).json({ error: 'Doctor/Practitioner with specified NIK not found in SATUSEHAT database', details: bundle });
    }
  } catch (error) {
    const status = error.response ? error.response.status : 500;
    const errorData = error.response ? error.response.data : error.message;
    addLog('2b. Fetch Practitioner (NIK: ' + nik + ')', 'error', { url }, errorData, status, error.message);
    res.status(status).json({
      error: 'Failed to retrieve Practitioner data',
      details: errorData
    });
  }
});

// Step 3: POST Location
app.post('/api/location', async (req, res) => {
  const orgId = sessionState.orgId;
  const locationCode = `Poliklinik-Umum-001`;
  
  const payload = {
    resourceType: "Location",
    status: "active",
    name: "Ruang Poli Umum",
    description: "Ruangan Poliklinik Pelayanan Umum Fasyankes",
    mode: "instance",
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/location/${orgId}`,
        value: locationCode
      }
    ],
    type: [
      {
        coding: [
          {
            system: "http://terminology.hl7.org/CodeSystem/v3-RoleCode",
            code: "R",
            display: "Room"
          }
        ]
      }
    ],
    physicalType: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/location-physical-type",
          code: "ro",
          display: "Room"
        }
      ]
    },
    managingOrganization: {
      reference: `Organization/${orgId}`
    }
  };

  addLog('3. Create Location (Poli Umum)', 'request', payload, null, 'pending');

  if (sessionState.mockMode) {
    // Simulated Location Creation
    const mockResponse = {
      resourceType: "Location",
      id: "L-mock-" + Math.floor(Math.random() * 100000),
      status: "active",
      name: payload.name,
      description: payload.description,
      mode: "instance",
      identifier: payload.identifier,
      type: payload.type,
      physicalType: payload.physicalType,
      managingOrganization: payload.managingOrganization
    };
    sessionState.locationId = mockResponse.id;
    sessionState.locationData = mockResponse;
    addLog('3. Create Location (Poli Umum)', 'response', payload, mockResponse, 201);
    return res.status(201).json(mockResponse);
  }

  // Real Integration
  if (!sessionState.accessToken) {
    addLog('3. Create Location (Poli Umum)', 'error', payload, { error: 'Unauthorized' }, 401);
    return res.status(401).json({ error: 'OAuth2 Token missing. Please run Step 1 first.' });
  }

  try {
    const response = await axios.post(`${sessionState.fhirUrl}/Location`, payload, {
      headers: {
        'Authorization': `Bearer ${sessionState.accessToken}`,
        'Content-Type': 'application/json'
      }
    });

    sessionState.locationId = response.data.id;
    sessionState.locationData = response.data;
    addLog('3. Create Location (Poli Umum)', 'response', payload, response.data, 201);
    res.status(201).json(response.data);
  } catch (error) {
    const status = error.response ? error.response.status : 500;
    const errorData = error.response ? error.response.data : error.message;
    addLog('3. Create Location (Poli Umum)', 'error', payload, errorData, status, error.message);
    res.status(status).json({
      error: 'Failed to create Location resource',
      details: errorData
    });
  }
});

// Step 4: POST Encounter
app.post('/api/encounter', async (req, res) => {
  const patientId = sessionState.patientIhs || req.body.patientIhs;
  const practitionerId = sessionState.practitionerIhs || req.body.practitionerIhs;
  const locationId = sessionState.locationId || req.body.locationId;
  const orgId = sessionState.orgId;

  if (!patientId || !practitionerId || !locationId) {
    const missing = [];
    if (!patientId) missing.push('Patient IHS ID');
    if (!practitionerId) missing.push('Practitioner IHS ID');
    if (!locationId) missing.push('Location ID');
    
    addLog('4. Register Encounter', 'error', null, { error: 'Missing references', missing }, 400);
    return res.status(400).json({
      error: 'Missing required reference IDs',
      message: `Pastikan Anda telah menjalankan langkah sebelumnya. Data kurang: ${missing.join(', ')}`
    });
  }

  // Current ISO 8601 timestamp in UTC (Z)
  const currentUtcTimestamp = new Date().toISOString();

  const payload = {
    resourceType: "Encounter",
    status: "arrived",
    class: {
      system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
      code: "AMB",
      display: "ambulatory"
    },
    subject: {
      reference: `Patient/${patientId}`,
      display: "Pasien Dummy SATUSEHAT"
    },
    participant: [
      {
        type: [
          {
            coding: [
              {
                system: "http://terminology.hl7.org/CodeSystem/v3-ParticipationType",
                code: "PPRF",
                display: "primary performer"
              }
            ]
          }
        ],
        individual: {
          reference: `Practitioner/${practitionerId}`,
          display: "dr. Budi Setiawan"
        }
      }
    ],
    period: {
      start: currentUtcTimestamp
    },
    location: [
      {
        location: {
          reference: `Location/${locationId}`,
          display: "Ruang Poli Umum"
        },
        status: "active"
      }
    ],
    statusHistory: [
      {
        status: "arrived",
        period: {
          start: currentUtcTimestamp
        }
      }
    ],
    serviceProvider: {
      reference: `Organization/${orgId}`
    }
  };

  addLog('4. Register Encounter (arrived + AMB)', 'request', payload, null, 'pending');

  if (sessionState.mockMode) {
    // Simulated Encounter Creation
    const mockResponse = {
      resourceType: "Encounter",
      id: "E-mock-" + Math.floor(Math.random() * 1000000),
      status: "arrived",
      class: payload.class,
      subject: payload.subject,
      participant: payload.participant,
      period: payload.period,
      location: payload.location,
      statusHistory: payload.statusHistory,
      serviceProvider: payload.serviceProvider
    };
    sessionState.encounterId = mockResponse.id;
    sessionState.encounterData = mockResponse;
    addLog('4. Register Encounter (arrived + AMB)', 'response', payload, mockResponse, 201);
    return res.status(201).json(mockResponse);
  }

  // Real Integration
  if (!sessionState.accessToken) {
    addLog('4. Register Encounter (arrived + AMB)', 'error', payload, { error: 'Unauthorized' }, 401);
    return res.status(401).json({ error: 'OAuth2 Token missing. Please run Step 1 first.' });
  }

  try {
    const response = await axios.post(`${sessionState.fhirUrl}/Encounter`, payload, {
      headers: {
        'Authorization': `Bearer ${sessionState.accessToken}`,
        'Content-Type': 'application/json'
      }
    });

    sessionState.encounterId = response.data.id;
    sessionState.encounterData = response.data;
    addLog('4. Register Encounter (arrived + AMB)', 'response', payload, response.data, 201);
    res.status(201).json(response.data);
  } catch (error) {
    const status = error.response ? error.response.status : 500;
    const errorData = error.response ? error.response.data : error.message;
    addLog('4. Register Encounter (arrived + AMB)', 'error', payload, errorData, status, error.message);
    res.status(status).json({
      error: 'Failed to create Encounter resource',
      details: errorData
    });
  }
});

// Trigger full integration flow automatically (step 1 to 4)
app.post('/api/flow/run', async (req, res) => {
  addLog('Run Full Integration Flow', 'info', null, null, 'pending');
  const results = {};
  
  try {
    // Step 1: Authentication
    let tokenRes;
    if (sessionState.mockMode) {
      sessionState.accessToken = 'mock_jwt_token_satusehat_sandbox_example_' + Math.random().toString(36).substring(2, 15);
      tokenRes = { access_token: sessionState.accessToken };
    } else {
      const params = new URLSearchParams();
      params.append('client_id', sessionState.clientId);
      params.append('client_secret', sessionState.clientSecret);
      const resAuth = await axios.post(`${sessionState.authUrl}/accesstoken`, params, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });
      sessionState.accessToken = resAuth.data.access_token;
      tokenRes = resAuth.data;
    }
    results.auth = tokenRes;

    // Step 2a: Patient
    let patientRes;
    const patientUrl = `${sessionState.fhirUrl}/Patient?identifier=https://fhir.kemkes.go.id/id/nik|${sessionState.patientNik}`;
    if (sessionState.mockMode) {
      sessionState.patientIhs = '100000000000001';
      patientRes = { id: sessionState.patientIhs, resourceType: 'Patient' };
    } else {
      const resPat = await axios.get(patientUrl, { headers: { 'Authorization': `Bearer ${sessionState.accessToken}` } });
      if (!resPat.data.entry || resPat.data.entry.length === 0) throw new Error('Patient not found');
      sessionState.patientIhs = resPat.data.entry[0].resource.id;
      patientRes = resPat.data;
    }
    results.patient = patientRes;

    // Step 2b: Practitioner
    let practitionerRes;
    const practitionerUrl = `${sessionState.fhirUrl}/Practitioner?identifier=https://fhir.kemkes.go.id/id/nik|${sessionState.practitionerNik}`;
    if (sessionState.mockMode) {
      sessionState.practitionerIhs = '100000000000002';
      practitionerRes = { id: sessionState.practitionerIhs, resourceType: 'Practitioner' };
    } else {
      const resPrac = await axios.get(practitionerUrl, { headers: { 'Authorization': `Bearer ${sessionState.accessToken}` } });
      if (!resPrac.data.entry || resPrac.data.entry.length === 0) throw new Error('Practitioner not found');
      sessionState.practitionerIhs = resPrac.data.entry[0].resource.id;
      practitionerRes = resPrac.data;
    }
    results.practitioner = practitionerRes;

    // Step 3: Location
    let locationRes;
    const locationPayload = {
      resourceType: "Location",
      status: "active",
      name: "Ruang Poli Umum",
      description: "Ruangan Poliklinik Pelayanan Umum Fasyankes",
      mode: "instance",
      identifier: [{ system: `http://sys-ids.kemkes.go.id/location/${sessionState.orgId}`, value: `Poliklinik-Umum-001` }],
      type: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/v3-RoleCode", code: "R", display: "Room" }] }],
      physicalType: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/location-physical-type", code: "ro", display: "Room" }] },
      managingOrganization: { reference: `Organization/${sessionState.orgId}` }
    };
    if (sessionState.mockMode) {
      sessionState.locationId = "L-mock-" + Math.floor(Math.random() * 100000);
      locationRes = { id: sessionState.locationId, ...locationPayload };
    } else {
      const resLoc = await axios.post(`${sessionState.fhirUrl}/Location`, locationPayload, {
        headers: { 'Authorization': `Bearer ${sessionState.accessToken}`, 'Content-Type': 'application/json' }
      });
      sessionState.locationId = resLoc.data.id;
      locationRes = resLoc.data;
    }
    results.location = locationRes;

    // Step 4: Encounter
    let encounterRes;
    const currentUtcTimestamp = new Date().toISOString();
    const encounterPayload = {
      resourceType: "Encounter",
      status: "arrived",
      class: { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "AMB", display: "ambulatory" },
      subject: { reference: `Patient/${sessionState.patientIhs}`, display: "Pasien Dummy" },
      participant: [{
        type: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/v3-ParticipationType", code: "PPRF", display: "primary performer" }] }],
        individual: { reference: `Practitioner/${sessionState.practitionerIhs}`, display: "dr. Budi Setiawan" }
      }],
      period: { start: currentUtcTimestamp },
      location: [{ location: { reference: `Location/${sessionState.locationId}`, display: "Ruang Poli Umum" }, status: "active" }],
      statusHistory: [{ status: "arrived", period: { start: currentUtcTimestamp } }],
      serviceProvider: { reference: `Organization/${sessionState.orgId}` }
    };
    if (sessionState.mockMode) {
      sessionState.encounterId = "E-mock-" + Math.floor(Math.random() * 1000000);
      encounterRes = { id: sessionState.encounterId, ...encounterPayload };
    } else {
      const resEnc = await axios.post(`${sessionState.fhirUrl}/Encounter`, encounterPayload, {
        headers: { 'Authorization': `Bearer ${sessionState.accessToken}`, 'Content-Type': 'application/json' }
      });
      sessionState.encounterId = resEnc.data.id;
      encounterRes = resEnc.data;
    }
    results.encounter = encounterRes;

    addLog('Run Full Integration Flow', 'response', null, { message: 'Full chain completed successfully!', encounterId: sessionState.encounterId }, 200);
    res.json({ success: true, message: 'Full flow completed!', results });
  } catch (error) {
    const errorMsg = error.response ? JSON.stringify(error.response.data) : error.message;
    addLog('Run Full Integration Flow', 'error', null, { error: errorMsg }, 500, error.message);
    res.status(500).json({ error: 'Flow execution broke', details: errorMsg });
  }
});

// Fallback to serve index.html for undefined routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server
app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(` SATUSEHAT FHIR R4 Integration Server running on:      `);
  console.log(` http://localhost:${PORT}                               `);
  console.log(` Environment: ${sessionState.mockMode ? 'SIMULATION / MOCK' : 'LIVE SATUSEHAT SANDBOX'}`);
  console.log(`=======================================================`);
});
