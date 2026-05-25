const firebase = require('../firebase/firebase-node');

const respond = (res, data) => res.json(data);
const err = (res, msg) => respond(res, { success: false, error: msg });

function requireRole(req, res, roles) {
    if (!req.session.role) {
        err(res, 'Unauthorized: Please log in');
        return false;
    }
    if (Array.isArray(roles)) {
        if (!roles.includes(req.session.role)) {
            err(res, 'Unauthorized: Insufficient permissions');
            return false;
        }
    } else {
        if (req.session.role !== roles) {
            err(res, 'Unauthorized: Insufficient permissions');
            return false;
        }
    }
    return true;
}

async function searchCollection(cPath, field, value) {
    const data = await firebase.firebaseGet(cPath);
    const results = {};
    if (data && typeof data === 'object' && !data.firebase_error) {
        for (const [id, item] of Object.entries(data)) {
            if (item && item[field] == value) {
                results[id] = item;
            }
        }
    }
    return results;
}

async function checkUniqueness(email, phone) {
    const cols = [
        ['/users', 'User_Email', 'User_Phone'],
        ['/staff', 'Staff_Email', 'Staff_Phone'],
        ['/hotel_owners', 'HotelOwner_Email', 'HotelOwner_Phone']
    ];
    for (const c of cols) {
        let resEmail = await searchCollection(c[0], c[1], email);
        if (Object.keys(resEmail).length > 0) return "Email already registered.";
        let resPhone = await searchCollection(c[0], c[2], phone);
        if (Object.keys(resPhone).length > 0) return "Phone already registered.";
    }
    return true;
}

const getFirstKey = (obj) => Object.keys(obj)[0];

module.exports = {
    respond,
    err,
    requireRole,
    searchCollection,
    checkUniqueness,
    getFirstKey
};
