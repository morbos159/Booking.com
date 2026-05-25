const { firebaseGet, firebasePut, firebasePatch, firebaseDelete, getNextId, fbToArray, handleImageUpload } = require('../firebase/firebase-node');
const { respond, requireRole } = require('../utils/helpers');

module.exports = {
    getHotels: async (req, res) => {
        const isAdmin = req.query.admin === '1';
        const hotelsRaw = await firebaseGet('/hotels');
        const roomsRaw = await firebaseGet('/rooms');
        let hotels = fbToArray(hotelsRaw);
        let rooms = fbToArray(roomsRaw);
        
        // Use dummy data if Firebase is empty
        if (!hotels || hotels.length === 0) {
            hotels = [
                {
                    Hotel_ID: '1',
                    Hotel_Name: 'Grand Plaza Hotel',
                    Hotel_City: 'Manila',
                    Hotel_Country: 'Philippines',
                    Hotel_Description: 'Luxury 5-star hotel in the heart of Manila',
                    Hotel_Rating: 5,
                    Hotel_Status: 'Approved',
                    Hotel_Image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&q=80'
                },
                {
                    Hotel_ID: '2',
                    Hotel_Name: 'Sunset Beach Resort',
                    Hotel_City: 'Boracay',
                    Hotel_Country: 'Philippines',
                    Hotel_Description: 'Beachfront resort with stunning ocean views',
                    Hotel_Rating: 4,
                    Hotel_Status: 'Approved',
                    Hotel_Image: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=80'
                },
                {
                    Hotel_ID: '3',
                    Hotel_Name: 'Mountain Hideaway',
                    Hotel_City: 'Baguio',
                    Hotel_Country: 'Philippines',
                    Hotel_Description: 'Peaceful mountain retreat with cool climate',
                    Hotel_Rating: 4,
                    Hotel_Status: 'Approved',
                    Hotel_Image: 'https://images.unsplash.com/photo-1542314503-37143e4feacc?w=600&q=80'
                }
            ];
        }
        if (!rooms || rooms.length === 0) {
            rooms = [
                { Room_HotelID: '1', Room_Price: '150' },
                { Room_HotelID: '2', Room_Price: '120' },
                { Room_HotelID: '3', Room_Price: '100' }
            ];
        }
        
        const roomPricesByHotel = {};
        for (const r of rooms) {
            if (r.Room_HotelID && r.Room_Price) {
                const price = parseFloat(r.Room_Price);
                if (!roomPricesByHotel[r.Room_HotelID] || price < roomPricesByHotel[r.Room_HotelID]) {
                    roomPricesByHotel[r.Room_HotelID] = price;
                }
            }
        }
        
        const filtered = [];
        for (const h of hotels) {
            if (!isAdmin && h.Hotel_Status !== 'Approved') continue;
            h.Min_Price = roomPricesByHotel[h.Hotel_ID] || null;
            filtered.push(h);
        }
        return respond(res, { success: true, data: filtered });
    },

    registerHotel: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        if (!req.body.name) return err(res, 'Hotel name is required');
        const id = await getNextId('hotels');
        const city = req.body.city || '';
        const country = req.body.country || 'Philippines';
        
        const data = {
            Hotel_ID: String(id), Hotel_Name: req.body.name || '', Hotel_Type: req.body.type || 'Hotel',
            Hotel_Address: city + (country ? ', ' + country : ''), Hotel_City: city, Hotel_Country: country,
            Hotel_Description: req.body.description || '', Hotel_Rating: req.body.stars || 4,
            Hotel_Amenities: req.body.amenities || '',
            Hotel_OwnerID: req.body.ownerId || 0,
            Hotel_Status: 'Pending',
            Hotel_DateCreated: new Date().toISOString().slice(0, 19).replace('T', ' '),
            Hotel_Image: 'https://images.unsplash.com/photo-1455587734955-081b22074882?w=600&q=80'
        };

        const hotelImage = req.files ? req.files.find(f => f.fieldname === 'hotelImage') : null;
        if (hotelImage) {
            const img = await handleImageUpload(hotelImage, 'hotel');
            if (img) data.Hotel_Image = img;
        }

        await firebasePut(`/hotels/${id}`, data);
        return respond(res, { success: true, id });
    },

    updateHotel: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        const id = req.body.id;
        
        if (req.session.role === 'hotel_owner') {
            const h = await firebaseGet(`/hotels/${id}`);
            if (!h || h.Hotel_OwnerID != req.session.user_id) return err(res, 'Unauthorized');
        }

        const city = req.body.city || '';
        const country = req.body.country || 'Philippines';
        
        const data = {
            Hotel_Name: req.body.name || '', Hotel_Type: req.body.type || 'Hotel',
            Hotel_Address: city + (country ? ', ' + country : ''), Hotel_City: city, Hotel_Country: country,
            Hotel_Description: req.body.description || '', Hotel_Rating: req.body.stars || 4,
            Hotel_Amenities: req.body.amenities || ''
        };

        const hotelImage = req.files ? req.files.find(f => f.fieldname === 'hotelImage') : null;
        if (hotelImage) {
            const img = await handleImageUpload(hotelImage, 'hotel');
            if (img) data.Hotel_Image = img;
        }

        await firebasePatch(`/hotels/${id}`, data);
        return respond(res, { success: true, id });
    },

    updateHotelStatus: async (req, res) => {
        if (!requireRole(req, res, 'admin')) return;
        await firebasePatch(`/hotels/${req.body.id}`, { Hotel_Status: req.body.status }); 
        return respond(res, { success: true });
    },

    deleteHotel: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner'])) return;
        const id = req.body.id;

        if (req.session.role === 'hotel_owner') {
            const h = await firebaseGet(`/hotels/${id}`);
            if (!h || h.Hotel_OwnerID != req.session.user_id) return err(res, 'Unauthorized');
        }

        const staff = await firebaseGet('/staff') || {};
        for (const sid of Object.keys(staff)) {
            if (staff[sid].Staff_HotelID == id) await firebasePatch(`/staff/${sid}`, { Staff_HotelID: null });
        }
        
        const rooms = await firebaseGet('/rooms') || {};
        const bks = await firebaseGet('/bookings') || {};
        for (const rid of Object.keys(rooms)) {
            if (rooms[rid].Room_HotelID == id) {
                for (const bid of Object.keys(bks)) {
                    if (bks[bid].Book_RoomID == rid) {
                        await firebaseDelete(`/cancellations/${bid}`); 
                        await firebaseDelete(`/bookings/${bid}`);
                    }
                }
                await firebaseDelete(`/rooms/${rid}`);
            }
        }
        await firebaseDelete(`/hotels/${id}`); 
        return respond(res, { success: true });
    }
};
