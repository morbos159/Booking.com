const authController = require('../controllers/authController');
const userController = require('../controllers/userController');
const hotelController = require('../controllers/hotelController');
const roomController = require('../controllers/roomController');
const bookingController = require('../controllers/bookingController');
const { respond, err } = require('../utils/helpers');

const actionMap = {
    // Auth Actions
    'login': authController.login,
    'logout': authController.logout,
    'checkSession': authController.checkSession,
    'signup': authController.signup,
    'signup_staff': authController.signup_staff,
    'changePassword': authController.changePassword,

    // User Actions
    'getUsers': userController.getUsers,
    'getStaff': userController.getStaff,
    'getHotelOwners': userController.getHotelOwners,
    'deleteUser': userController.deleteUser,
    'updateUser': userController.updateUser,
    'updateStaff': userController.updateStaff,
    'updateHotelOwner': userController.updateHotelOwner,
    'updateUserStatus': userController.updateUserStatus,
    'adminCreateUser': userController.adminCreateUser,

    // Hotel Actions
    'getHotels': hotelController.getHotels,
    'registerHotel': hotelController.registerHotel,
    'updateHotel': hotelController.updateHotel,
    'updateHotelStatus': hotelController.updateHotelStatus,
    'deleteHotel': hotelController.deleteHotel,

    // Room Actions
    'getRooms': roomController.getRooms,
    'addRoom': roomController.addRoom,
    'updateRoom': roomController.updateRoom,
    'updateRoomStatus': roomController.updateRoomStatus,
    'deleteRoom': roomController.deleteRoom,

    // Booking Actions
    'getBookings': bookingController.getBookings,
    'createBooking': bookingController.createBooking,
    'updateBookingStatus': bookingController.updateBookingStatus,
    'deleteBooking': bookingController.deleteBooking,
    'getCancellations': bookingController.getCancellations
};

module.exports = async (req, res) => {
    const action = req.query.action || req.body.action || '';
    
    try {
        if (actionMap[action]) {
            await actionMap[action](req, res);
        } else {
            return respond(res, { success: false, error: 'Unknown action' });
        }
    } catch (e) {
        console.error(e);
        return err(res, 'Server error: ' + e.message);
    }
};
