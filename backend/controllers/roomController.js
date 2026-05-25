const { firebaseGet, firebasePut, firebasePatch, firebaseDelete, getNextId, fbToArray } = require('../firebase/firebase-node');
const { respond, requireRole } = require('../utils/helpers');

module.exports = {
    getRooms: async (req, res) => {
        const raw = await firebaseGet('/rooms');
        let data = fbToArray(raw);
        data = data.filter(r => r.Room_Type && r.Room_HotelID && r.Room_Price); // Filter out corrupt rooms
        data.forEach(item => { if (!item.Room_Status) item.Room_Status = 'available'; });
        return respond(res, { success: true, data });
    },

    addRoom: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        if (!req.body.type || !req.body.hotelId) return err(res, 'Missing room details');
        
        if (req.session.role === 'hotel_owner') {
            const h = await firebaseGet(`/hotels/${req.body.hotelId}`);
            if (!h || h.Hotel_OwnerID != req.session.user_id) return err(res, 'Unauthorized to add room to this hotel');
        }

        const id = await getNextId('rooms');
        const data = {
            Room_ID: String(id), Room_Type: req.body.type, Room_MaxGuests: req.body.capacity || 2,
            Room_Price: req.body.price || 0, Room_Status: req.body.status || 'available',
            Room_HotelID: req.body.hotelId, Room_DateCreated: new Date().toISOString().slice(0, 19).replace('T', ' ')
        };
        await firebasePut(`/rooms/${id}`, data);
        return respond(res, { success: true, id });
    },

    updateRoom: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        const id = req.body.id;
        
        if (req.session.role === 'hotel_owner') {
            const r = await firebaseGet(`/rooms/${id}`);
            if (!r) return err(res, 'Room not found');
            const h = await firebaseGet(`/hotels/${r.Room_HotelID}`);
            if (!h || h.Hotel_OwnerID != req.session.user_id) return err(res, 'Unauthorized');
        }

        const data = {
            Room_Type: req.body.type || '', Room_MaxGuests: req.body.capacity || 2,
            Room_Price: req.body.price || 0, Room_Status: req.body.status || 'available'
        };
        await firebasePatch(`/rooms/${id}`, data);
        return respond(res, { success: true, id });
    },

    updateRoomStatus: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner', 'staff'])) return;
        const id = req.body.id;

        if (req.session.role !== 'admin') {
            const r = await firebaseGet(`/rooms/${id}`);
            if (!r) return err(res, 'Room not found');
            const h = await firebaseGet(`/hotels/${r.Room_HotelID}`);
            if (!h) return err(res, 'Hotel not found');
            
            if (req.session.role === 'hotel_owner' && h.Hotel_OwnerID != req.session.user_id) return err(res, 'Unauthorized');
            if (req.session.role === 'staff' && h.Hotel_StaffID != req.session.user_id) return err(res, 'Unauthorized');
        }

        await firebasePatch(`/rooms/${id}`, { Room_Status: req.body.status }); 
        return respond(res, { success: true });
    },

    deleteRoom: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        const id = req.body.id; 

        if (req.session.role === 'hotel_owner') {
            const r = await firebaseGet(`/rooms/${id}`);
            if (!r) return err(res, 'Room not found');
            const h = await firebaseGet(`/hotels/${r.Room_HotelID}`);
            if (!h || h.Hotel_OwnerID != req.session.user_id) return err(res, 'Unauthorized');
        }

        const bks = await firebaseGet('/bookings') || {};
        for (const bid of Object.keys(bks)) {
            if (bks[bid].Book_RoomID == id) {
                await firebaseDelete(`/cancellations/${bid}`); 
                await firebaseDelete(`/bookings/${bid}`);
            }
        }
        await firebaseDelete(`/rooms/${id}`); 
        return respond(res, { success: true });
    }
};
