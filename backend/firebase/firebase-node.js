const axios = require('axios');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

const FIREBASE_BASE_URL = 'https://booking-c9e4a-default-rtdb.asia-southeast1.firebasedatabase.app';
const FIREBASE_SECRET = '';
const FIREBASE_STORAGE_BUCKET = 'booking-c9e4a.appspot.com';
const SERVICE_ACCOUNT_PATH = path.join(__dirname, 'service-account.json');

async function firebaseRequest(method, endpoint, data = null, queryParams = {}) {
    let url = `${FIREBASE_BASE_URL}/${endpoint.replace(/^\//, '')}.json`;
    if (FIREBASE_SECRET) queryParams.auth = FIREBASE_SECRET;
    
    const queryString = new URLSearchParams(queryParams).toString();
    if (queryString) url += `?${queryString}`;

    try {
        const config = {
            method: method.toLowerCase(),
            url: url,
            headers: { 'Content-Type': 'application/json' },
            data: data
        };
        const response = await axios(config);
        if (response.data && response.data.error) {
            return { firebase_error: response.data.error };
        }
        return response.data;
    } catch (error) {
        return { firebase_error: error.message };
    }
}

async function firebaseGet(path) { return await firebaseRequest('GET', path); }
async function firebasePut(path, data) { return await firebaseRequest('PUT', path, data); }
async function firebasePost(path, data) { return await firebaseRequest('POST', path, data); }
async function firebasePatch(path, data) { return await firebaseRequest('PATCH', path, data); }
async function firebaseDelete(path) { return await firebaseRequest('DELETE', path); }

async function firebaseQuery(path, orderBy, equalTo, numericValue = false) {
    const params = {
        orderBy: `"${orderBy}"`,
        equalTo: numericValue ? equalTo : `"${equalTo}"`
    };
    const result = await firebaseRequest('GET', path, null, params);
    if (!result || result.firebase_error || typeof result !== 'object') return [];
    return result;
}

async function getNextId(collection) {
    const current = await firebaseGet(`/counters/${collection}`);
    const next = (!isNaN(current) && current !== null) ? parseInt(current) + 1 : 1;
    await firebasePut(`/counters/${collection}`, next);
    return next;
}

function fbToArray(result, idField = null) {
    if (!result || result.firebase_error || typeof result !== 'object') return [];
    const arr = [];
    for (const [id, item] of Object.entries(result)) {
        if (typeof item !== 'object' || item === null) continue;
        if (idField) item[idField] = id;
        arr.push(item);
    }
    return arr;
}

async function getStorageToken() {
    if (!fs.existsSync(SERVICE_ACCOUNT_PATH)) return null;
    const sa = JSON.parse(fs.readFileSync(SERVICE_ACCOUNT_PATH, 'utf8'));
    
    const now = Math.floor(Date.now() / 1000);
    const payload = {
        iss: sa.client_email,
        sub: sa.client_email,
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
        scope: 'https://www.googleapis.com/auth/devstorage.read_write'
    };

    const token = jwt.sign(payload, sa.private_key, { algorithm: 'RS256' });

    try {
        const response = await axios.post('https://oauth2.googleapis.com/token', new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: token
        }).toString(), {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        });
        return response.data.access_token || null;
    } catch (e) {
        return null;
    }
}

async function uploadToStorage(tmpPath, remoteName, mimeType) {
    const token = await getStorageToken();
    if (!token) return null;

    const encodedName = encodeURIComponent(remoteName);
    const url = `https://firebasestorage.googleapis.com/v0/b/${FIREBASE_STORAGE_BUCKET}/o?name=${encodedName}`;

    try {
        const fileData = fs.readFileSync(tmpPath);
        const response = await axios.post(url, fileData, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': mimeType
            }
        });
        if (!response.data || !response.data.name) return null;
        const encoded = encodeURIComponent(response.data.name);
        return `https://firebasestorage.googleapis.com/v0/b/${FIREBASE_STORAGE_BUCKET}/o/${encoded}?alt=media`;
    } catch (e) {
        return null;
    }
}

async function handleImageUpload(file, prefix = 'img') {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!file || !file.path || !allowed.includes(file.mimetype) || file.size > 5 * 1024 * 1024) {
        return null;
    }

    const ext = path.extname(file.originalname).replace('.', '') || 'jpg';
    const remoteName = `${prefix}_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;

    const url = await uploadToStorage(file.path, remoteName, file.mimetype);
    if (url) {
        fs.unlinkSync(file.path); // remove temp file
        return url;
    }

    // Fallback: local upload
    const uploadDir = path.join(__dirname, '../assets/uploads/');
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
    const localPath = path.join(uploadDir, remoteName);
    fs.copyFileSync(file.path, localPath);
    fs.unlinkSync(file.path);
    return `/assets/uploads/${remoteName}`;
}

module.exports = {
    firebaseGet,
    firebasePut,
    firebasePost,
    firebasePatch,
    firebaseDelete,
    firebaseQuery,
    getNextId,
    fbToArray,
    handleImageUpload
};
