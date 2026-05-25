const bcrypt = require('bcrypt');
const { firebaseGet, firebasePut, firebasePatch, firebaseDelete, getNextId, fbToArray } = require('../firebase/firebase-node');
const { respond, err, requireRole, checkUniqueness } = require('../utils/helpers');

module.exports = {
    getUsers: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner', 'staff'])) return;
        const [usersRaw, staffRaw, ownersRaw] = await Promise.all([
            firebaseGet('/users'),
            firebaseGet('/staff'),
            firebaseGet('/hotel_owners')
        ]);
        
        const users = fbToArray(usersRaw).map(u => ({
            User_ID: u.User_ID, User_FName: u.User_FName, User_LName: u.User_LName,
            User_Email: u.User_Email, User_Phone: u.User_Phone, User_Role: u.User_Role || 'Guest',
            User_Status: u.User_Status || 'Active', User_DateCreated: u.User_DateCreated,
            User_HotelID: null
        }));
        const staff = fbToArray(staffRaw).map(s => ({
            User_ID: s.Staff_ID, User_FName: s.Staff_FName, User_LName: s.Staff_LName,
            User_Email: s.Staff_Email, User_Phone: s.Staff_Phone, User_Role: 'staff',
            User_Status: s.Staff_Status || 'Active', User_DateCreated: s.Created_At || s.Staff_DateCreated,
            User_HotelID: s.Staff_HotelID || null
        }));
        const owners = fbToArray(ownersRaw).map(o => ({
            User_ID: o.HotelOwner_ID, User_FName: o.HotelOwner_FName, User_LName: o.HotelOwner_LName,
            User_Email: o.HotelOwner_Email, User_Phone: o.HotelOwner_Phone, User_Role: 'hotel_owner',
            User_Status: o.HotelOwner_Status || 'Active', User_DateCreated: o.HotelOwner_DateCreated,
            User_HotelID: null
        }));
        
        const data = [...users, ...staff, ...owners];
        return respond(res, { success: true, data });
    },

    getStaff: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        const raw = await firebaseGet('/staff');
        const data = fbToArray(raw);
        data.forEach(item => { if (!item.Staff_Status) item.Staff_Status = 'Active'; });
        return respond(res, { success: true, data });
    },

    getHotelOwners: async (req, res) => {
        if (!requireRole(req, res, ['admin'])) return;
        const raw = await firebaseGet('/hotel_owners');
        const data = fbToArray(raw);
        data.forEach(item => { if (!item.HotelOwner_Status) item.HotelOwner_Status = 'Active'; });
        return respond(res, { success: true, data });
    },

    deleteUser: async (req, res) => {
        if (!requireRole(req, res, 'admin')) return;
        const id = req.body.id; const type = req.body.type || 'user';
        const coll = type === 'staff' ? 'staff' : (type === 'hotel_owner' ? 'hotel_owners' : 'users');
        
        const u = await firebaseGet(`/${coll}/${id}`);
        if (u && u.User_Email && u.User_Email.toLowerCase() === 'admin@gmail.com') return err(res, 'Cannot delete admin');

        if (type === 'staff') {
            const hotels = await firebaseGet('/hotels') || {};
            for (const hid of Object.keys(hotels)) {
                if (hotels[hid].Hotel_StaffID == id) await firebasePatch(`/hotels/${hid}`, { Hotel_StaffID: null });
            }
        } else if (type === 'hotel_owner') {
            const hotels = await firebaseGet('/hotels') || {};
            for (const hid of Object.keys(hotels)) {
                if (hotels[hid].Hotel_OwnerID == id) await firebasePatch(`/hotels/${hid}`, { Hotel_OwnerID: null, Hotel_Status: 'Rejected' });
            }
        }
        await firebaseDelete(`/${coll}/${id}`); 
        return respond(res, { success: true });
    },

    updateUser: async (req, res) => {
        const id = req.body.id; 
        if (req.session.role !== 'admin' && req.session.user_id != id) return err(res, 'Unauthorized');
        const u = await firebaseGet(`/users/${id}`);
        if (u && u.User_Email && u.User_Email.toLowerCase() === 'admin@gmail.com' && req.body.email.toLowerCase() !== 'admin@gmail.com') return err(res, 'Admin email cannot change');
        await firebasePatch(`/users/${id}`, {
            User_FName: req.body.fname, User_LName: req.body.lname,
            User_Email: req.body.email, User_Phone: req.body.phone, User_Country: req.body.country
        });
        return respond(res, { success: true });
    },

    updateStaff: async (req, res) => {
        if (req.session.role !== 'admin' && req.session.role !== 'hotel_owner' && req.session.user_id != req.body.id) return err(res, 'Unauthorized');
        await firebasePatch(`/staff/${req.body.id}`, {
            Staff_FName: req.body.fname, Staff_LName: req.body.lname,
            Staff_Email: req.body.email, Staff_Phone: req.body.phone, Staff_HotelID: req.body.hotelId || null
        }); 
        return respond(res, { success: true });
    },

    updateHotelOwner: async (req, res) => {
        if (req.session.role !== 'admin' && req.session.user_id != req.body.id) return err(res, 'Unauthorized');
        await firebasePatch(`/hotel_owners/${req.body.id}`, {
            HotelOwner_FName: req.body.fname, HotelOwner_LName: req.body.lname,
            HotelOwner_Email: req.body.email, HotelOwner_Phone: req.body.phone, HotelOwner_Country: req.body.country
        }); 
        return respond(res, { success: true });
    },

    updateUserStatus: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        const id = req.body.id; const type = req.body.type || 'user'; const status = req.body.status || 'Active';
        if (type === 'staff') await firebasePatch(`/staff/${id}`, { Staff_Status: status });
        else if (type === 'hotel_owner') await firebasePatch(`/hotel_owners/${id}`, { HotelOwner_Status: status });
        else {
            const u = await firebaseGet(`/users/${id}`);
            if (u && u.User_Email && u.User_Email.toLowerCase() === 'admin@gmail.com') return err(res, 'Admin cannot be deactivated');
            await firebasePatch(`/users/${id}`, { User_Status: status });
        }
        return respond(res, { success: true });
    },

    adminCreateUser: async (req, res) => {
        if (!requireRole(req, res, 'admin')) return;
        const role = req.body.role || 'user'; const email = req.body.email; const phone = req.body.phone || '';
        const chk = await checkUniqueness(email, phone);
        if (chk !== true) return err(res, chk);

        const hashed = await bcrypt.hash(req.body.password, 10); 
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        let id;
        
        if (role === 'staff') {
            id = await getNextId('staff');
            await firebasePut(`/staff/${id}`, {
                Staff_ID: String(id), Staff_FName: req.body.fname, Staff_LName: req.body.lname,
                Staff_Email: email, Staff_Phone: phone, Staff_Role: 'staff',
                Staff_HotelID: req.body.hotelId || null, Staff_Password: hashed, Created_At: now
            });
        } else if (role === 'hotel_owner') {
            id = await getNextId('hotel_owners');
            await firebasePut(`/hotel_owners/${id}`, {
                HotelOwner_ID: String(id), HotelOwner_FName: req.body.fname, HotelOwner_LName: req.body.lname,
                HotelOwner_Email: email, HotelOwner_Phone: phone, HotelOwner_Country: req.body.country,
                HotelOwner_Password: hashed, HotelOwner_DateCreated: now
            });
        } else {
            id = await getNextId('users');
            await firebasePut(`/users/${id}`, {
                User_ID: String(id), User_FName: req.body.fname, User_LName: req.body.lname,
                User_Email: email, User_Phone: phone, User_Country: req.body.country,
                User_Role: 'Guest', User_Password: hashed, User_DateCreated: now
            });
        }
        return respond(res, { success: true, id });
    }
};
