const bcrypt = require('bcrypt');
const { firebaseGet, firebasePut, firebasePatch, getNextId } = require('../firebase/firebase-node');
const { respond, err, searchCollection, checkUniqueness, getFirstKey } = require('../utils/helpers');

module.exports = {
    login: async (req, res) => {
        const email = req.body.email || '';
        const pw = req.body.password || '';
        if (!email || !pw) return err(res, 'Email and password required');

        const collections = [
            { path: '/users', emailField: 'User_Email', pwField: 'User_Password', statusField: 'User_Status', type: 'user' },
            { path: '/staff', emailField: 'Staff_Email', pwField: 'Staff_Password', statusField: 'Staff_Status', type: 'staff' },
            { path: '/hotel_owners', emailField: 'HotelOwner_Email', pwField: 'HotelOwner_Password', statusField: 'HotelOwner_Status', type: 'hotel_owner' }
        ];

        for (const c of collections) {
            const results = await searchCollection(c.path, c.emailField, email);
            if (Object.keys(results).length > 0) {
                const id = getFirstKey(results);
                const user = results[id];
                
                let dbHash = user[c.pwField];
                if (dbHash && dbHash.startsWith('$2y$')) dbHash = dbHash.replace('$2y$', '$2a$');
                const match = await bcrypt.compare(pw, dbHash);
                if (match) {
                    if (user[c.statusField] && user[c.statusField].toLowerCase() === 'inactive') {
                        return err(res, 'Your account has been deactivated.');
                    }
                    
                    let role = c.type;
                    if (role === 'user' && user['User_Role'] && user['User_Role'].toLowerCase() === 'admin') role = 'admin';
                    
                    req.session.user_id = id;
                    req.session.role = role;
                    req.session.user_data = user;
                    
                    return respond(res, { success: true, user, type: role });
                }
            }
        }
        return err(res, 'Invalid email or password');
    },

    logout: async (req, res) => {
        req.session.destroy();
        return respond(res, { success: true });
    },

    checkSession: async (req, res) => {
        if (req.session.user_id && req.session.role) {
            return respond(res, { success: true, user_id: req.session.user_id, role: req.session.role, user: req.session.user_data });
        } else {
            return respond(res, { success: false });
        }
    },

    signup: async (req, res) => {
        const type = req.body.account_type || 'user';
        const email = req.body.email || '';
        const phone = req.body.phone || '';
        const pw = req.body.password || '';
        
        const chk = await checkUniqueness(email, phone);
        if (chk !== true) return err(res, chk);

        const hashed = await bcrypt.hash(pw, 10);
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

        if (type === 'hotel_owner') {
            const id = await getNextId('hotel_owners');
            const data = {
                HotelOwner_ID: String(id), HotelOwner_FName: req.body.fname, HotelOwner_LName: req.body.lname,
                HotelOwner_Email: email, HotelOwner_Phone: phone, HotelOwner_Country: req.body.country,
                HotelOwner_Password: hashed, HotelOwner_DateCreated: now
            };
            await firebasePut(`/hotel_owners/${id}`, data);
            req.session.user_id = String(id); req.session.role = 'hotel_owner'; req.session.user_data = data;
            return respond(res, { success: true, user_id: id });
        } else {
            const id = await getNextId('users');
            const data = {
                User_ID: String(id), User_FName: req.body.fname, User_LName: req.body.lname,
                User_Email: email, User_Phone: phone, User_Country: req.body.country,
                User_Password: hashed, User_Role: 'Guest', User_DateCreated: now
            };
            await firebasePut(`/users/${id}`, data);
            req.session.user_id = String(id); req.session.role = 'user'; req.session.user_data = data;
            return respond(res, { success: true, user_id: id });
        }
    },

    signup_staff: async (req, res) => {
        const email = req.body.email || '';
        const phone = req.body.phone || '';
        const pw = req.body.password || '';
        const chk = await checkUniqueness(email, phone);
        if (chk !== true) return err(res, chk);

        const id = await getNextId('staff');
        const data = {
            Staff_ID: String(id), Staff_FName: req.body.fname, Staff_LName: req.body.lname,
            Staff_Email: email, Staff_Phone: phone, Staff_Role: 'staff',
            Staff_HotelID: req.body.hotelId || null, 
            Staff_Password: await bcrypt.hash(pw, 10), Created_At: new Date().toISOString().slice(0, 19).replace('T', ' ')
        };
        await firebasePut(`/staff/${id}`, data);
        return respond(res, { success: true, staff_id: id });
    },

    changePassword: async (req, res) => {
        if (!req.session.user_id) return err(res, 'Unauthorized');
        const id = req.body.id; const role = req.body.role || 'user';
        if (req.session.role !== 'admin' && req.session.user_id != id) return err(res, 'Unauthorized to change this password');
        
        const oldPw = req.body.currentPassword; const newPw = req.body.newPassword;
        if (newPw.length < 6) return err(res, 'Password must be at least 6 characters');

        const coll = role === 'staff' ? 'staff' : (role === 'hotel_owner' ? 'hotel_owners' : 'users');
        const pwField = role === 'staff' ? 'Staff_Password' : (role === 'hotel_owner' ? 'HotelOwner_Password' : 'User_Password');
        
        const u = await firebaseGet(`/${coll}/${id}`);
        if (!u) return err(res, 'User not found');
        let dbHash = u[pwField];
        if (dbHash && dbHash.startsWith('$2y$')) dbHash = dbHash.replace('$2y$', '$2a$');
        const match = await bcrypt.compare(oldPw, dbHash);
        if (!match) return err(res, 'Current password incorrect');

        const hashed = await bcrypt.hash(newPw, 10);
        await firebasePatch(`/${coll}/${id}`, { [pwField]: hashed });
        return respond(res, { success: true });
    }
};
