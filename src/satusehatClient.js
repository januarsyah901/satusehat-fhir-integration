const { config } = require("./config");
const db = require("./db");

const dummyIds = {
  token: "mock-access-token",
  patientId: "1000000000000001",
  practitionerId: "7209061211900001",
  locationId: "mock-location-ruang-poli-umum",
  encounterId: "mock-encounter-arrived",
};

async function requestJson(url, options = {}) {
  const response = await fetch(url, options);
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message = typeof body === "string" ? body : JSON.stringify(body);
    const error = new Error(`SATUSEHAT error ${response.status}: ${message}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }

  return body;
}

async function getAccessToken() {
  const sessionState = db.getState();

  if (config.mockMode) {
    const mockRes = { access_token: dummyIds.token, token_type: "Bearer", mock: true };
    db.updateState({ accessToken: dummyIds.token });
    db.addLog('OAuth2 Authenticate', 'response', { grant_type: 'client_credentials' }, mockRes, 200);
    return mockRes;
  }

  // Return cached token if valid
  if (sessionState.accessToken && sessionState.tokenExpires > Date.now() + 60_000) {
    return { access_token: sessionState.accessToken, token_type: "Bearer" };
  }

  const params = new URLSearchParams({
    client_id: config.satusehat.clientId,
    client_secret: config.satusehat.clientSecret,
  });

  const reqBody = { client_id: config.satusehat.clientId };
  db.addLog('OAuth2 Authenticate', 'request', reqBody, null, 'pending');

  try {
    const response = await requestJson(`${config.satusehat.authUrl}/accesstoken?grant_type=client_credentials`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
    });

    const expiresIn = Number(response.expires_in || 3600);
    const expiresAt = Date.now() + expiresIn * 1000;
    
    db.updateState({
      accessToken: response.access_token,
      tokenExpires: expiresAt
    });

    db.addLog('OAuth2 Authenticate', 'response', reqBody, response, 200);
    return response;
  } catch (error) {
    db.addLog('OAuth2 Authenticate', 'error', reqBody, error.body || error.message, error.status || 500, error.message);
    throw error;
  }
}

async function findPatientByNik(token, nik) {
  const url = `${config.satusehat.fhirUrl}/Patient?identifier=https://fhir.kemkes.go.id/id/nik|${nik}`;
  db.addLog(`Fetch Patient (NIK: ${nik})`, 'request', { url }, null, 'pending');

  if (config.mockMode) {
    const mockRes = { id: dummyIds.patientId, nik, mock: true };
    db.updateState({ patientIhs: dummyIds.patientId });
    db.addLog(`Fetch Patient (NIK: ${nik})`, 'response', { url }, mockRes, 200);
    return mockRes;
  }

  try {
    const bundle = await requestJson(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const patient = bundle.entry?.[0]?.resource;
    if (!patient?.id) {
      const error = new Error(`Pasien dengan NIK ${nik} tidak ditemukan`);
      error.status = 404;
      db.addLog(`Fetch Patient (NIK: ${nik})`, 'error', { url }, bundle, 404, error.message);
      throw error;
    }

    const resData = { id: patient.id, resource: patient };
    db.updateState({ patientIhs: patient.id });
    db.addLog(`Fetch Patient (NIK: ${nik})`, 'response', { url }, resData, 200);
    return resData;
  } catch (error) {
    db.addLog(`Fetch Patient (NIK: ${nik})`, 'error', { url }, error.body || error.message, error.status || 500, error.message);
    throw error;
  }
}

async function findPractitionerByNik(token, nik) {
  const url = `${config.satusehat.fhirUrl}/Practitioner?identifier=https://fhir.kemkes.go.id/id/nik|${nik}`;
  db.addLog(`Fetch Practitioner (NIK: ${nik})`, 'request', { url }, null, 'pending');

  if (config.mockMode) {
    const mockRes = { id: dummyIds.practitionerId, nik, mock: true };
    db.updateState({ practitionerIhs: dummyIds.practitionerId });
    db.addLog(`Fetch Practitioner (NIK: ${nik})`, 'response', { url }, mockRes, 200);
    return mockRes;
  }

  try {
    const bundle = await requestJson(url, {
      headers: { Authorization: `Bearer ${token}` },
    });

    const practitioner = bundle.entry?.[0]?.resource;
    if (!practitioner?.id) {
      const error = new Error(`Dokter dengan NIK ${nik} tidak ditemukan`);
      error.status = 404;
      db.addLog(`Fetch Practitioner (NIK: ${nik})`, 'error', { url }, bundle, 404, error.message);
      throw error;
    }

    const resData = { id: practitioner.id, resource: practitioner };
    db.updateState({ practitionerIhs: practitioner.id });
    db.addLog(`Fetch Practitioner (NIK: ${nik})`, 'response', { url }, resData, 200);
    return resData;
  } catch (error) {
    db.addLog(`Fetch Practitioner (NIK: ${nik})`, 'error', { url }, error.body || error.message, error.status || 500, error.message);
    throw error;
  }
}

function buildLocationPayload({ orgId, name = "Ruang Poli Umum" }) {
  return {
    resourceType: "Location",
    status: "active",
    name,
    description: name,
    mode: "instance",
    physicalType: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/location-physical-type",
          code: "ro",
          display: "Room",
        },
      ],
    },
    managingOrganization: {
      reference: `Organization/${orgId}`,
    },
  };
}

async function createLocation(token, payload) {
  db.addLog('Create Location (Poli Umum)', 'request', payload, null, 'pending');

  if (config.mockMode) {
    const mockRes = { id: dummyIds.locationId, status: "active", payload, mock: true };
    db.updateState({ locationId: dummyIds.locationId });
    db.addLog('Create Location (Poli Umum)', 'response', payload, mockRes, 201);
    return mockRes;
  }

  const postLocation = (body) =>
    requestJson(`${config.satusehat.fhirUrl}/Location`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

  try {
    const data = await postLocation(payload);
    db.updateState({ locationId: data.id });
    db.addLog('Create Location (Poli Umum)', 'response', payload, data, 201);
    return data;
  } catch (error) {
    const issueText = error.body?.issue?.[0]?.details?.text || "";
    if (error.status !== 400 || !issueText.includes("Found duplicate")) {
      db.addLog('Create Location (Poli Umum)', 'error', payload, error.body || error.message, error.status || 500, error.message);
      throw error;
    }

    const suffix = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
    const retryPayload = {
      ...payload,
      name: `${payload.name} ${suffix}`,
      description: `${payload.description} ${suffix}`,
    };

    db.addLog('Create Location (Poli Umum) - Duplicate Retry', 'request', retryPayload, null, 'pending');
    try {
      const retryData = await postLocation(retryPayload);
      db.updateState({ locationId: retryData.id });
      db.addLog('Create Location (Poli Umum) - Duplicate Retry', 'response', retryPayload, retryData, 201);
      return retryData;
    } catch (retryError) {
      db.addLog('Create Location (Poli Umum) - Duplicate Retry', 'error', retryPayload, retryError.body || retryError.message, retryError.status || 500, retryError.message);
      throw retryError;
    }
  }
}

function buildEncounterPayload({
  orgId,
  serviceProviderId,
  patientId,
  practitionerId,
  locationId,
  timestamp,
}) {
  return {
    resourceType: "Encounter",
    identifier: [
      {
        system: `http://sys-ids.kemkes.go.id/encounter/${orgId}`,
        value: `ENC-${Date.now()}`,
      },
    ],
    status: "arrived",
    class: {
      system: "http://terminology.hl7.org/CodeSystem/v3-ActCode",
      code: "AMB",
      display: "ambulatory",
    },
    subject: {
      reference: `Patient/${patientId}`,
    },
    participant: [
      {
        individual: {
          reference: `Practitioner/${practitionerId}`,
        },
      },
    ],
    period: {
      start: timestamp,
    },
    location: [
      {
        location: {
          reference: `Location/${locationId}`,
        },
      },
    ],
    statusHistory: [
      {
        status: "arrived",
        period: {
          start: timestamp,
        },
      },
    ],
    serviceProvider: {
      reference: `Organization/${serviceProviderId || orgId}`,
    },
  };
}

async function createEncounter(token, payload) {
  db.addLog('Register Encounter (arrived + AMB)', 'request', payload, null, 'pending');

  if (config.mockMode) {
    const mockRes = { id: dummyIds.encounterId, status: "arrived", payload, mock: true };
    db.updateState({ encounterId: dummyIds.encounterId });
    db.addLog('Register Encounter (arrived + AMB)', 'response', payload, mockRes, 201);
    return mockRes;
  }

  try {
    const data = await requestJson(`${config.satusehat.fhirUrl}/Encounter`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    db.updateState({ encounterId: data.id });
    db.addLog('Register Encounter (arrived + AMB)', 'response', payload, data, 201);
    return data;
  } catch (error) {
    db.addLog('Register Encounter (arrived + AMB)', 'error', payload, error.body || error.message, error.status || 500, error.message);
    throw error;
  }
}

async function runRegistrationFlow({
  patientNik = "1000000000000001",
  practitionerNik = "7209061211900001",
  locationName = "Ruang Poli Umum",
  serviceProviderId = config.satusehat.serviceProviderId,
} = {}) {
  db.addLog('Run Full Registration Flow', 'info', { patientNik, practitionerNik, locationName }, null, 'pending');

  try {
    const tokenResponse = await getAccessToken();
    const token = tokenResponse.access_token;
    const patient = await findPatientByNik(token, patientNik);
    const practitioner = await findPractitionerByNik(token, practitionerNik);
    const locationPayload = buildLocationPayload({
      orgId: config.satusehat.orgId,
      name: locationName,
    });
    const location = await createLocation(token, locationPayload);
    const timestamp = new Date().toISOString();
    const encounterPayload = buildEncounterPayload({
      orgId: config.satusehat.orgId,
      serviceProviderId,
      patientId: patient.id,
      practitionerId: practitioner.id,
      locationId: location.id,
      timestamp,
    });
    const encounter = await createEncounter(token, encounterPayload);

    const result = {
      mode: config.mockMode ? "mock" : "real",
      patient_id: patient.id,
      practitioner_id: practitioner.id,
      location_id: location.id,
      service_provider_id: serviceProviderId,
      encounter_id: encounter.id,
      timestamp,
      encounter,
    };

    db.addLog('Run Full Registration Flow', 'response', { patientNik, practitionerNik }, result, 201);
    return result;
  } catch (error) {
    db.addLog('Run Full Registration Flow', 'error', { patientNik, practitionerNik }, error.body || error.message, error.status || 500, error.message);
    throw error;
  }
}

module.exports = {
  getAccessToken,
  findPatientByNik,
  findPractitionerByNik,
  buildLocationPayload,
  createLocation,
  buildEncounterPayload,
  createEncounter,
  runRegistrationFlow,
};
