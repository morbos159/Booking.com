const { firebaseGet, firebasePut, firebasePatch, firebaseDelete, getNextId, fbToArray } = require('../firebase/firebase-node');
const { respond, err, requireRole } = require('../utils/helpers');

module.exports = {
    getBookings: async (req, res) => {
        if (!req.session.role) return err(res, 'Unauthorized');
        const raw = await firebaseGet('/bookings');
        let data = fbToArray(raw);
        if (req.session.role === 'user') {
            data = data.filter(b => b.Book_UserID == req.session.user_id);
        }
        data.forEach(item => { if (!item.Book_Status) item.Book_Status = 'Pending'; });
        return respond(res, { success: true, data });
    },

    createBooking: async (req, res) => {
        if (!req.session.user_id) return err(res, 'Unauthorized: Please log in to book');
        const roomId = req.body.roomId;
        const hotelId = req.body.hotelId;
        const checkInStr = req.body.checkIn;
        const checkOutStr = req.body.checkOut;
        const checkIn = new Date(checkInStr).getTime();
        const checkOut = new Date(checkOutStr).getTime();
        
        if (!roomId || !hotelId || !checkIn || !checkOut) {
            return err(res, 'Missing booking details');
        }

        const roomRaw = await firebaseGet(`/rooms/${roomId}`);
        if (!roomRaw || !roomRaw.Room_Price) return err(res, 'Room not found or invalid');
        if (roomRaw.Room_Status && roomRaw.Room_Status.toLowerCase() !== 'available') {
            return err(res, 'Room is not available');
        }

        const rawBks = await firebaseGet('/bookings');
        const allBks = fbToArray(rawBks);
        for (const b of allBks) {
            if (b.Book_RoomID == roomId && ['pending', 'confirmed'].includes((b.Book_Status || '').toLowerCase())) {
                const existingIn = new Date(b.Book_Checkin).getTime();
                const existingOut = new Date(b.Book_Checkout).getTime();
                if (checkIn < existingOut && checkOut > existingIn) {
                    return err(res, 'This room is already booked for the selected dates.');
                }
            }
        }

        const diffTime = Math.abs(checkOut - checkIn);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        if (diffDays < 1) return err(res, 'Invalid dates');
        
        const roomPrice = parseFloat(roomRaw.Room_Price) || 0;
        const calculatedTotal = roomPrice * diffDays;

        const id = await getNextId('bookings');
        const data = {
            Book_ID: String(id), Book_UserID: req.session.user_id, Book_RoomID: roomId, Book_HotelID: hotelId,
            Book_Checkin: checkInStr, Book_Checkout: checkOutStr, Book_Total: calculatedTotal,
            Book_Status: 'Pending', Book_Date: new Date().toISOString().slice(0, 19).replace('T', ' '),
            Book_Guests: req.body.guests || 2, Book_SpecialReq: req.body.specialReq || ''
        };
        await firebasePut(`/bookings/${id}`, data);
        return respond(res, { success: true });
    },

    updateBookingStatus: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner', 'staff'])) return;
        const id = req.body.id;
        let status = req.body.status || 'Pending';
        status = status.charAt(0).toUpperCase() + status.slice(1);
        
        const bk = await firebaseGet(`/bookings/${id}`);
        if (!bk) return err(res, 'Booking not found');

        if (req.session.role !== 'admin') {
            const h = await firebaseGet(`/hotels/${bk.Book_HotelID}`);
            if (!h) return err(res, 'Hotel not found');
            if (req.session.role === 'hotel_owner' && h.Hotel_OwnerID != req.session.user_id) return err(res, 'Unauthorized');
            if (req.session.role === 'staff' && h.Hotel_StaffID != req.session.user_id) return err(res, 'Unauthorized');
        }

        const patch = { Book_Status: status };
        const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
        if (status === 'Confirmed' || status === 'Checked_in') patch.Actual_CheckIn = now;
        if (status === 'Completed') patch.Actual_CheckOut = now;

        await firebasePatch(`/bookings/${id}`, patch);

        const skip = req.body.skipCancellationRecord === '1';
        if (status.toLowerCase() === 'cancelled' && !skip && (bk.Book_Status || '').toLowerCase() === 'confirmed') {
            const cid = await getNextId('cancellations');
            await firebasePut(`/cancellations/${cid}`, {
                Cancel_ID: String(cid), Cancel_BookingID: id, Cancel_Reason: req.body.reason || '',
                Cancel_RefundAmount: bk.Book_Total, Cancel_Date: now
            });
        }
        return respond(res, { success: true });
    },

    deleteBooking: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'user'])) return;
        const id = req.body.id;
        
        if (req.session.role === 'user') {
            const bk = await firebaseGet(`/bookings/${id}`);
            if (!bk || bk.Book_UserID != req.session.user_id) return err(res, 'Unauthorized');
        }
        
        await firebaseDelete(`/bookings/${id}`); 
        return respond(res, { success: true });
    },

    getCancellations: async (req, res) => {
        if (!requireRole(req, res, ['admin', 'hotel_owner', 'staff'])) return;
        const cancelsRaw = await firebaseGet('/cancellations');
        const bksRaw = await firebaseGet('/bookings') || {};
        const rmsRaw = await firebaseGet('/rooms') || {};
        
        const cancels = fbToArray(cancelsRaw);
        const resData = [];
        for (const c of cancels) {
            const bid = c.Cancel_BookingID;
            const b = bksRaw[bid];
            if (b) {
                c.Book_UserID = b.Book_UserID; c.Book_RoomID = b.Book_RoomID;
                c.Book_Checkin = b.Book_Checkin; c.Book_Checkout = b.Book_Checkout;
                c.Book_Total = b.Book_Total;
                const rid = b.Book_RoomID;
                if (rmsRaw[rid]) c.Room_HotelID = rmsRaw[rid].Room_HotelID;
            }
            resData.push(c);
        }
        resData.sort((a, b) => new Date(b.Cancel_Date) - new Date(a.Cancel_Date));
        return respond(res, { success: true, data: resData });
    }
};
