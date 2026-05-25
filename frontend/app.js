document.addEventListener('DOMContentLoaded', async () => {
  await checkAuth();
  await initData();
  setSearchDefaults();
  renderFeaturedHotels();
  // Close dropdown on outside click
  document.addEventListener('click', e => {
    const btn = document.getElementById('userMenuBtn');
    const drop = document.getElementById('userDropdown');
    if (btn && drop && !btn.contains(e.target) && !drop.contains(e.target)) {
      drop.classList.add('hidden');
    }
  });
});

// ========== DATA LAYER ==========
const DB = {
  get: k => JSON.parse(localStorage.getItem('bk_' + k) || 'null'),
  set: (k, v) => localStorage.setItem('bk_' + k, JSON.stringify(v)),
};

async function initData() {
  try {
    const isAdmin = currentUser && currentUser.role === 'admin';
    const skip = Promise.reject(new Error('skipped'));
    
    const hotelsUrl = isAdmin
      ? '/api?action=getHotels&admin=1'
      : '/api?action=getHotels';
      
    const reqs = await Promise.allSettled([
      isAdmin ? fetch('/api?action=getUsers') : skip,
      isAdmin ? fetch('/api?action=getStaff') : skip,
      isAdmin ? fetch('/api?action=getHotelOwners') : skip,
      fetch(hotelsUrl),
      fetch('/api?action=getRooms'),
      currentUser ? fetch('/api?action=getBookings') : skip,
      isAdmin ? fetch('/api?action=getCancellations') : skip
    ]);
    const processRes = async (res) => { if (res.status === 'fulfilled') { try { return await res.value.json(); } catch(e){} } return {success: false}; };
    const [uRes, sRes, oRes, hRes, rRes, bRes, cRes] = await Promise.all(reqs.map(processRes));

    // Process Users (combine Guests, Staff, and HotelOwners into the `users` array the UI expects)
    const users = [];
    if (uRes.success) {
      uRes.data.forEach(u => users.push({
        id: String(u.User_ID),
        firstName: u.User_FName,
        lastName: u.User_LName,
        email: u.User_Email,
        phone: u.User_Phone,
        role: u.User_Role === 'Admin' ? 'admin' : (u.User_Role === 'HotelOwner' ? 'hotel_owner' : 'user'),
        createdAt: u.User_DateCreated?.split(' ')[0] || '',
        status: (u.User_Status || 'active').toLowerCase(),
        country: u.User_Country || ''
      }));
    }
    if (sRes.success) {
      sRes.data.forEach(s => users.push({
        id: String(s.Staff_ID),
        firstName: s.Staff_FName,
        lastName: s.Staff_LName,
        email: s.Staff_Email,
        phone: s.Staff_Phone,
        role: 'staff',
        hotelId: String(s.Staff_HotelID || ''),
        createdAt: s.Created_At?.split(' ')[0] || '',
        status: (s.Staff_Status || 'active').toLowerCase(),
        country: s.Staff_Country || ''
      }));
    }
    if (oRes.success) {
      oRes.data.forEach(o => users.push({
        id: String(o.HotelOwner_ID),
        firstName: o.HotelOwner_FName || o.HotelOwner_Name?.split(' ')[0] || o.HotelOwner_Name || 'Owner',
        lastName: o.HotelOwner_LName || o.HotelOwner_Name?.split(' ').slice(1).join(' ') || '',
        email: o.HotelOwner_Email,
        phone: o.HotelOwner_Phone,
        role: 'hotel_owner',
        createdAt: o.HotelOwner_DateCreated?.split(' ')[0] || '',
        status: (o.HotelOwner_Status || 'active').toLowerCase(),
        country: o.HotelOwner_Country || ''
      }));
    }

    // Process Hotels
    const hotels = [];
    if (hRes.success) {
      hRes.data.forEach(h => hotels.push({
        id: String(h.Hotel_ID),
        name: h.Hotel_Name,
        location: h.Hotel_Address,
        city: h.Hotel_City,
        country: h.Hotel_Country,
        description: h.Hotel_Description,
        price: parseFloat(h.Min_Price || 0),
        rating: parseFloat(h.Hotel_Rating || 4.5),
        reviews: Math.floor(Math.random() * 500) + 50, // mock reviews count
        stars: Math.round(parseFloat(h.Hotel_Rating || 4.5)),
        ownerId: String(h.Hotel_OwnerID),
        status: h.Hotel_Status?.toLowerCase() || 'pending',
        amenities: h.Hotel_Amenities ? h.Hotel_Amenities.split(',').map(a => a.trim()) : ['Free WiFi'],
        image: (h.Hotel_Image ? h.Hotel_Image.replace('uploads/', 'assets/uploads/') : '') || 'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?w=600&q=80',
        createdAt: h.Hotel_DateCreated?.split(' ')[0] || '',
        category: h.Hotel_Type || 'Hotel'
      }));
    }

    // Process Rooms
    const rooms = [];
    if (rRes.success) {
      rRes.data.forEach(r => rooms.push({
        id: String(r.Room_ID),
        hotelId: String(r.Room_HotelID),
        type: r.Room_Type,
        price: parseFloat(r.Room_Price || 0),
        capacity: parseInt(r.Room_MaxGuests || 2),
        available: r.Room_Status?.toLowerCase() === 'available',
        status: r.Room_Status?.toLowerCase() || 'available',
        size: '40 sqm',
        beds: '1 King Bed',
        assignedStaff: []
      }));
    }

    // Process Bookings
    const bookings = [];
    if (bRes.success) {
      bRes.data.forEach(b => {
        const room = rooms.find(rm => rm.id === String(b.Book_RoomID));
        bookings.push({
          id: String(b.Book_ID),
          userId: String(b.Book_UserID),
          hotelId: room ? room.hotelId : null,
          roomId: String(b.Book_RoomID),
          checkIn: b.Book_Checkin,
          checkOut: b.Book_Checkout,
          actualCheckIn: b.Actual_CheckIn || null,
          actualCheckOut: b.Actual_CheckOut || null,
          guests: parseInt(b.Book_Guests || 2),
          specialReq: b.Book_SpecialReq || '',
          total: parseFloat(b.Book_Total || 0),
          status: b.Book_Status?.toLowerCase() || 'pending',
          createdAt: b.Book_Date?.split(' ')[0] || ''
        });
      });
    }


    DB.set('users', users);
    DB.set('hotels', hotels);
    DB.set('rooms', rooms);
    DB.set('bookings', bookings);

    // Process Cancellations
    const cancellations = [];
    if (cRes && cRes.success) {
      cRes.data.forEach(c => cancellations.push({
        id: String(c.Cancel_ID),
        bookingId: String(c.Cancel_BookingID),
        userId: String(c.Book_UserID || ''),
        hotelId: String(c.Room_HotelID || ''),
        roomId: String(c.Book_RoomID || ''),
        checkIn: c.Book_Checkin || '',
        checkOut: c.Book_Checkout || '',
        reason: c.Cancel_Reason || '',
        refund: parseFloat(c.Cancel_RefundAmount || 0),
        cancelledAt: c.Cancel_Date?.split(' ')[0] || ''
      }));
    }
    DB.set('cancellations', cancellations);
    DB.set('init', true);
  } catch (err) {
    console.error('Failed to initialize data from API:', err);
  }
}

// ========== HELPERS ==========
let currentUser = null, currentHotelId = null, searchCache = [];
function getId() { return 'id_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5); }

function showView(id) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const v = document.getElementById(id);
  if (v) { v.classList.add('active'); window.scrollTo(0, 0); }
  // Hide navbar on login/signup/dashboard views — dashboards manage their own nav
  const navbar = document.getElementById('mainNav');
  const dashboardViews = ['loginView', 'signupView', 'adminView', 'ownerView', 'staffView'];
  if (navbar) {
    if (dashboardViews.includes(id)) {
      navbar.style.display = 'none';
    } else {
      navbar.style.display = '';
    }
  }
  if (id === 'myBookingsView') renderMyBookings();
  if (id === 'profileView') renderProfileView();
  if (id === 'adminView') adminTab('overview');
  if (id === 'ownerView') ownerTab('overview');
  if (id === 'staffView') staffTab('assigned');
  toggleUserMenu(false);
}

function goHome() { showView('homeView'); renderFeaturedHotels(); }
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function closeModalOutside(e, id) { if (e.target.id === id) closeModal(id); }
function switchModal(from, to) { closeModal(from); openModal(to); }

function togglePwdVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  const icon = btn.querySelector('i');
  if (input.type === 'password') {
    input.type = 'text';
    icon.classList.replace('fa-eye', 'fa-eye-slash');
  } else {
    input.type = 'password';
    icon.classList.replace('fa-eye-slash', 'fa-eye');
  }
}

function toggleUserMenu(force) {
  const d = document.getElementById('userDropdown');
  if (!d) return;
  if (force === false) { d.classList.add('hidden'); return; }
  d.classList.toggle('hidden');
}

function showToast(msg, type = 'success') {
  const t = document.getElementById('toast');
  const icon = document.getElementById('toastIcon');
  document.getElementById('toastMsg').textContent = msg;
  icon.className = type === 'success' ? 'fa-solid fa-circle-check text-green-400 text-base flex-shrink-0' : type === 'error' ? 'fa-solid fa-circle-xmark text-red-400 text-base flex-shrink-0' : 'fa-solid fa-circle-info text-blue-400 text-base flex-shrink-0';
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 3200);
}

function showConfirm(title, msg, cb) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmMessage').textContent = msg;
  document.getElementById('confirmOkBtn').onclick = () => { cb(); closeModal('confirmDialog'); };
  openModal('confirmDialog');
}

function starsHTML(n) {
  let h = '';
  for (let i = 0; i < 5; i++) h += `<i class="fa-solid fa-star ${i < Math.round(n) ? 'text-bk-gold' : 'text-gray-200'} text-xs"></i>`;
  return h;
}

function ratingLabel(r) {
  if (r >= 4.5) return 'Exceptional';
  if (r >= 4.0) return 'Excellent';
  if (r >= 3.5) return 'Very Good';
  return 'Good';
}

function badgeClass(s) {
  const m = { pending: 'badge-pending', approved: 'badge-approved', rejected: 'badge-rejected', confirmed: 'badge-confirmed', completed: 'badge-completed', cancelled: 'badge-cancelled' };
  return m[s] || 'bg-gray-100 text-gray-600';
}

function formatDate(d) { if (!d) return '—'; return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
function nightsBetween(a, b) { if (!a || !b) return 0; const d = (new Date(b) - new Date(a)) / (86400000); return d > 0 ? d : 0; }
function avatarLetter(u) { return (u.firstName || u.email || 'U')[0].toUpperCase(); }

// ========== GUEST PICKER ==========
function toggleGuestPicker(e, suffix = '') {
  if (e && e.stopPropagation) e.stopPropagation();
  const id = suffix ? suffix : 'guestPicker';
  const picker = document.getElementById(id);
  if (picker) picker.classList.toggle('hidden');
}
function changeGuest(type, delta, suffix = '') {
  const sfx = suffix === '2' ? '2' : '';
  const idMap = { adults: 'gAdults' + sfx, children: 'gChildren' + sfx, rooms: 'gRooms' + sfx };
  const minMap = { adults: 1, children: 0, rooms: 1 };
  const el = document.getElementById(idMap[type]);
  if (!el) return;
  let val = parseInt(el.textContent) + delta;
  val = Math.max(minMap[type], Math.min(30, val));
  el.textContent = val;
  // Keep rooms sensible relative to adults
  if (type === 'adults') {
    const rooms = document.getElementById('gRooms' + sfx);
    if (rooms && parseInt(rooms.textContent) > val) rooms.textContent = val;
  }
}
function applyGuestPicker(suffix = '') {
  const sfx = suffix === '2' ? '2' : '';
  const pId = suffix === '2' ? 'guestPicker2' : 'guestPicker';
  const adults = parseInt(document.getElementById('gAdults' + sfx)?.textContent || 2);
  const children = parseInt(document.getElementById('gChildren' + sfx)?.textContent || 0);
  const rooms = parseInt(document.getElementById('gRooms' + sfx)?.textContent || 1);
  const total = adults + children;

  const searchGuestsEl = document.getElementById('searchGuests' + sfx);
  if (searchGuestsEl) searchGuestsEl.value = total;
  const searchRoomsEl = document.getElementById('searchRooms' + sfx);
  if (searchRoomsEl) searchRoomsEl.value = rooms;

  const aLabel = adults + (adults === 1 ? ' adult' : ' adults');
  const cLabel = children + (children === 1 ? ' child' : ' children');
  const rLabel = rooms + (rooms === 1 ? ' room' : ' rooms');

  const summaryEl = document.getElementById('guestSummary' + sfx);
  if (summaryEl) summaryEl.textContent = `${aLabel} · ${cLabel} · ${rLabel}`;

  document.getElementById(pId)?.classList.add('hidden');
}
// Close picker on outside click
document.addEventListener('click', () => {
  document.getElementById('guestPicker')?.classList.add('hidden');
  document.getElementById('guestPicker2')?.classList.add('hidden');
});

function setSearchDefaults() {
  const ci = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const co = new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];
  ['searchCheckin', 'searchCheckout', 'searchCheckin2', 'searchCheckout2'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = id.includes('Checkout') || id.includes('checkout') ? co : ci;
  });
}

// ========== VALIDATION ==========
function validateEmail(email) {
  try {
    if (!email || typeof email !== 'string') throw new Error('Email is required');
    const trimmed = email.trim().toLowerCase();
    const gmailRegex = /^[a-zA-Z0-9._%-]+@gmail\.com$/;
    if (!gmailRegex.test(trimmed)) throw new Error('Please enter a valid Gmail address (example@gmail.com)');
    return trimmed;
  } catch (err) {
    throw new Error(err.message || 'Invalid email format');
  }
}

function validatePhone(phone) {
  try {
    if (!phone || typeof phone !== 'string') throw new Error('Phone number is required');
    const cleaned = phone.trim().replace(/[\s\-()]/g, '');
    const phoneRegex = /^(09\d{9}|(63|\+63)9\d{9})$/;
    if (!phoneRegex.test(cleaned)) throw new Error('Phone must be a valid PH number (e.g., 09123456789 or 639123456789)');
    return cleaned;
  } catch (err) {
    throw new Error(err.message || 'Invalid phone format');
  }
}

function validatePassword(pw) {
  try {
    if (!pw || typeof pw !== 'string') throw new Error('Password is required');
    if (pw.length < 6) throw new Error('Password must be at least 6 characters');
    return pw;
  } catch (err) {
    throw new Error(err.message || 'Invalid password');
  }
}

// ========== AUTH ==========
function normalizeUser(raw, type) {
  if (type === 'staff') {
    return { id: raw.Staff_ID, firstName: raw.Staff_FName, lastName: raw.Staff_LName, email: raw.Staff_Email, phone: raw.Staff_Phone, role: 'staff', hotelId: raw.Staff_HotelID || null, createdAt: (raw.Created_At || '').split(' ')[0] };
  } else if (type === 'hotel_owner') {
    return { id: raw.HotelOwner_ID, firstName: raw.HotelOwner_FName, lastName: raw.HotelOwner_LName, email: raw.HotelOwner_Email, phone: raw.HotelOwner_Phone, role: 'hotel_owner', createdAt: (raw.HotelOwner_DateCreated || '').split(' ')[0] };
  } else {
    const role = (raw.User_Role || '').toLowerCase() === 'admin' ? 'admin' : 'user';
    return { id: raw.User_ID, firstName: raw.User_FName, lastName: raw.User_LName, email: raw.User_Email, phone: raw.User_Phone, role: role, createdAt: (raw.User_DateCreated || '').split(' ')[0] };
  }
}

async function checkAuth() {
  try {
    const res = await fetch('/api?action=checkSession').then(r => r.json());
    if (res.success && res.user) {
      currentUser = normalizeUser(res.user, res.role);
      sessionStorage.setItem('bk_uid', currentUser.id);
      sessionStorage.setItem('bk_role', currentUser.role);
      sessionStorage.setItem('bk_user_data', JSON.stringify(res.user));
    } else {
      currentUser = null;
      sessionStorage.removeItem('bk_uid');
      sessionStorage.removeItem('bk_role');
      sessionStorage.removeItem('bk_user_data');
    }
    updateNavForUser();
  } catch (e) {
    console.error('Session check failed', e);
  }
}

function updateNavForUser() {
  const gn = document.getElementById('guestNav');
  const un = document.getElementById('userNav');
  const heroGuest = document.getElementById('heroGuestCta');
  const heroUser = document.getElementById('heroUserWelcome');
  if (currentUser) {
    gn.classList.add('hidden');
    un.classList.remove('hidden'); un.classList.add('flex');
    const name = currentUser.firstName + ' ' + currentUser.lastName;
    const letter = avatarLetter(currentUser);
    document.getElementById('navAvatar').textContent = letter;
    document.getElementById('navUserName').textContent = currentUser.firstName;
    document.getElementById('dropUserName').textContent = name;
    document.getElementById('dropUserRole').textContent = { admin: 'Administrator', hotel_owner: 'Hotel Owner / Partner', staff: 'Hotel Staff', user: 'Genius Level 1' }[currentUser.role] || 'Guest';
    if (document.getElementById('heroAvatar')) document.getElementById('heroAvatar').textContent = letter;
    if (document.getElementById('heroUserName')) document.getElementById('heroUserName').textContent = 'Welcome, ' + currentUser.firstName + '!';
    if (heroGuest) heroGuest.classList.add('hidden');
    if (heroUser) heroUser.classList.remove('hidden');
    document.querySelectorAll('.admin-only').forEach(el => el.classList.toggle('hidden', currentUser.role !== 'admin'));
    document.querySelectorAll('.owner-only').forEach(el => el.classList.toggle('hidden', currentUser.role !== 'hotel_owner'));
    document.querySelectorAll('.staff-only').forEach(el => el.classList.toggle('hidden', currentUser.role !== 'staff'));
    document.querySelectorAll('.user-only').forEach(el => el.classList.toggle('hidden', !['user', 'hotel_owner'].includes(currentUser.role)));
  } else {
    gn.classList.remove('hidden');
    un.classList.add('hidden'); un.classList.remove('flex');
    if (heroGuest) heroGuest.classList.remove('hidden');
    if (heroUser) heroUser.classList.add('hidden');
  }
}

function doLogin(e) {
  e.preventDefault();
  try {
    const email = document.getElementById('loginEmail').value.trim().toLowerCase();
    const pw = document.getElementById('loginPassword').value;
    const errEl = document.getElementById('loginError');
    if (!email || !pw) throw new Error('Email and password are required');
    const formData = new FormData();
    formData.append('action', 'login');
    formData.append('email', email);
    formData.append('password', pw);
    fetch('/api', { method: 'POST', body: formData })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          const type = data.type || 'user';
          currentUser = normalizeUser(data.user, type);
          sessionStorage.setItem('bk_uid', currentUser.id);
          sessionStorage.setItem('bk_role', type);
          sessionStorage.setItem('bk_user_data', JSON.stringify(data.user));
          updateNavForUser();
          errEl.classList.add('hidden');
          showToast('Welcome back, ' + currentUser.firstName + '!');
          if (currentUser.role === 'staff') { setTimeout(() => showView('staffView'), 400); }
          else if (currentUser.role === 'hotel_owner') { setTimeout(() => showView('ownerView'), 400); }
          else if (currentUser.role === 'admin') { setTimeout(() => showView('adminView'), 400); }
          else { showView('homeView'); }
        } else {
          throw new Error(data.error || 'Login failed');
        }
      })
      .catch(err => { errEl.textContent = err.message || 'Login failed.'; errEl.classList.remove('hidden'); });
  } catch (err) {
    const errEl = document.getElementById('loginError');
    errEl.textContent = err.message || 'Login failed.';
    errEl.classList.remove('hidden');
  }
}

function doSignup(e) {
  e.preventDefault();
  try {
    const first = document.getElementById('signupFirst').value.trim();
    const last = document.getElementById('signupLast').value.trim();
    const email = document.getElementById('signupEmail').value.trim().toLowerCase();
    const phone = document.getElementById('signupPhone').value;
    const country = document.getElementById('signupCountry').value.trim();
    const pw = document.getElementById('signupPassword').value;
    const confirm_pw = document.getElementById('signupConfirmPassword').value;
    const account_type = document.getElementById('signupRole').value || 'user';
    const errEl = document.getElementById('signupError');
    const sucEl = document.getElementById('signupSuccess');

    // Validate inputs
    if (!first || !last) throw new Error('First and last names are required');
    if (!email) throw new Error('Email is required');
    if (!phone) throw new Error('Phone number is required');
    if (!pw || !confirm_pw) throw new Error('Password and confirmation are required');

    if (pw !== confirm_pw) throw new Error('Passwords do not match');

    // Validate email format (any valid email)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address');
    }

    // Validate phone (PH format: 09XXXXXXXXX, 11 digits)
    const cleanPhone = phone.replace(/[\s\-]/g, '');
    if (!/^09\d{9}$/.test(cleanPhone)) {
      throw new Error('Phone must be a valid PH number starting with 09 (e.g. 09123456789)');
    }

    // Validate password length
    if (pw.length < 6) {
      throw new Error('Password must be at least 6 characters');
    }

    errEl.classList.add('hidden');

    // Call PHP API
    const formData = new FormData();
    formData.append('action', 'signup');
    formData.append('account_type', account_type);
    formData.append('fname', first);
    formData.append('lname', last);
    formData.append('email', email);
    formData.append('phone', phone);
    formData.append('country', country);
    formData.append('password', pw);
    formData.append('confirm_password', confirm_pw);

    fetch('/api', {
      method: 'POST',
      body: formData
    })
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          sucEl.textContent = data.message + ' Signing you in…';
          sucEl.classList.remove('hidden');
          setTimeout(() => {
            sucEl.classList.add('hidden');
            showView('loginView');
            document.getElementById('loginEmail').value = email;
          }, 1800);
        } else {
          throw new Error(data.error || 'Registration failed');
        }
      })
      .catch(err => {
        errEl.textContent = err.message || 'Registration failed. Please try again.';
        errEl.classList.remove('hidden');
      });
  } catch (err) {
    const errEl = document.getElementById('signupError');
    errEl.textContent = err.message || 'Registration failed. Please try again.';
    errEl.classList.remove('hidden');
  }
}

async function logout() {
  try { await fetch('/api?action=logout'); } catch(e) {}
  currentUser = null;
  sessionStorage.removeItem('bk_uid');
  sessionStorage.removeItem('bk_role');
  sessionStorage.removeItem('bk_user_data');
  updateNavForUser();
  showView('homeView');
  showToast('Signed out successfully', 'info');
}

// ========== PROFILE PAGE ==========
function renderProfileView() {
  if (!currentUser) { showView('loginView'); return; }
  toggleUserMenu(false);

  const roleLabels = { admin: 'Administrator', hotel_owner: 'Hotel Owner / Partner', staff: 'Hotel Staff', user: 'Genius Level 1' };

  // Update hero header
  const avatarEl = document.getElementById('profilePageAvatar');
  if (avatarEl) avatarEl.textContent = avatarLetter(currentUser);
  const nameEl = document.getElementById('profilePageName');
  if (nameEl) nameEl.textContent = currentUser.firstName + ' ' + currentUser.lastName;
  const roleEl = document.getElementById('profilePageRole');
  if (roleEl) roleEl.textContent = roleLabels[currentUser.role] || 'Guest';
  const emailEl = document.getElementById('profilePageEmail');
  if (emailEl) emailEl.textContent = currentUser.email || '';

  // Pre-fill Personal Info form
  const f = document.getElementById('profileFirst');
  const l = document.getElementById('profileLast');
  const e = document.getElementById('profileEmail');
  const p = document.getElementById('profilePhone');
  const c = document.getElementById('profileCountry');
  if (f) f.value = currentUser.firstName || '';
  if (l) l.value = currentUser.lastName  || '';
  if (e) e.value = currentUser.email     || '';
  if (p) p.value = currentUser.phone     || '';
  if (c) c.value = currentUser.country   || '';

  // Populate read-only account details
  const roleLabels2 = { admin: 'Administrator', hotel_owner: 'Hotel Owner / Partner', staff: 'Hotel Staff', user: 'Genius Level 1' };
  const roleEl2 = document.getElementById('profileReadRole');
  const statusEl = document.getElementById('profileReadStatus');
  const joinedEl = document.getElementById('profileReadJoined');
  if (roleEl2) roleEl2.textContent = roleLabels2[currentUser.role] || 'Guest';
  if (statusEl) {
    const isActive = !currentUser.status || currentUser.status === 'active';
    statusEl.textContent = isActive ? 'Active' : 'Inactive';
    statusEl.className = `text-sm font-semibold ${isActive ? 'text-green-600' : 'text-red-500'}`;
  }
  if (joinedEl) joinedEl.textContent = currentUser.createdAt ? formatDate(currentUser.createdAt) : '—';

  // Reset all messages & password fields
  ['profileInfoError','profileInfoSuccess','profilePwdError','profilePwdSuccess'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.classList.add('hidden'); const sp = el.querySelector('span'); if (sp) sp.textContent = ''; }
  });
  const cp = document.getElementById('profileCurrentPwd');
  const np = document.getElementById('profileNewPwd');
  const cnp = document.getElementById('profileConfirmPwd');
  if (cp) cp.value = '';
  if (np) np.value = '';
  if (cnp) cnp.value = '';

  // Always start on Personal Info tab
  switchProfilePage('info');
}

function switchProfilePage(tab) {
  const infoPanel = document.getElementById('profilePageInfoPanel');
  const pwdPanel  = document.getElementById('profilePagePwdPanel');
  const btnInfo   = document.getElementById('profileSideInfo');
  const btnPwd    = document.getElementById('profileSidePwd');
  if (!infoPanel || !pwdPanel) return;

  if (tab === 'info') {
    infoPanel.classList.remove('hidden');
    pwdPanel.classList.add('hidden');
    btnInfo?.classList.add('active-profile-side');
    btnPwd?.classList.remove('active-profile-side');
  } else {
    pwdPanel.classList.remove('hidden');
    infoPanel.classList.add('hidden');
    btnPwd?.classList.add('active-profile-side');
    btnInfo?.classList.remove('active-profile-side');
  }
}

function saveProfileInfo(e) {
  e.preventDefault();
  if (!currentUser) return;

  const errEl = document.getElementById('profileInfoError');
  const sucEl = document.getElementById('profileInfoSuccess');
  const showErr = (msg) => { const sp = errEl?.querySelector('span'); if(sp) sp.textContent = msg; errEl?.classList.remove('hidden'); sucEl?.classList.add('hidden'); };
  const showSuc = (msg) => { const sp = sucEl?.querySelector('span'); if(sp) sp.textContent = msg; sucEl?.classList.remove('hidden'); errEl?.classList.add('hidden'); };
  errEl?.classList.add('hidden');
  sucEl?.classList.add('hidden');

  const first = document.getElementById('profileFirst').value.trim();
  const last  = document.getElementById('profileLast').value.trim();
  const email = document.getElementById('profileEmail').value.trim().toLowerCase();
  const phone = document.getElementById('profilePhone').value.trim();
  const country = document.getElementById('profileCountry')?.value.trim() || '';

  if (!first || !last) return showErr('First and last name are required.');
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showErr('Please enter a valid email address.');
  if (!/^09\d{9}$/.test(phone.replace(/[\s\-]/g, ''))) return showErr('Phone must be a valid PH number (09XXXXXXXXX).');

  const role = currentUser.role;
  let action;
  if (role === 'staff') action = 'updateStaff';
  else if (role === 'hotel_owner') action = 'updateHotelOwner';
  else action = 'updateUser';

  const fd = new FormData();
  fd.append('action', action);
  fd.append('id', currentUser.id);
  fd.append('fname', first);
  fd.append('lname', last);
  fd.append('email', email);
  fd.append('phone', phone);
  fd.append('country', country);
  if (role === 'staff' && currentUser.hotelId) fd.append('hotelId', currentUser.hotelId);

  const btn = e.target.querySelector('button[type=submit]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving…'; }

  fetch('/api', { method: 'POST', body: fd })
    .then(r => r.json())
    .then(data => {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes'; }
      if (data.success) {
        currentUser.firstName = first;
        currentUser.lastName  = last;
        currentUser.email     = email;
        currentUser.phone     = phone;
        currentUser.country   = country;
        try {
          const raw = JSON.parse(sessionStorage.getItem('bk_user_data') || '{}');
          const rt  = sessionStorage.getItem('bk_role') || 'user';
          if (rt === 'staff') { raw.Staff_FName = first; raw.Staff_LName = last; raw.Staff_Email = email; raw.Staff_Phone = phone; }
          else if (rt === 'hotel_owner') { raw.HotelOwner_FName = first; raw.HotelOwner_LName = last; raw.HotelOwner_Email = email; raw.HotelOwner_Phone = phone; }
          else { raw.User_FName = first; raw.User_LName = last; raw.User_Email = email; raw.User_Phone = phone; }
          sessionStorage.setItem('bk_user_data', JSON.stringify(raw));
        } catch(_) {}
        updateNavForUser();
        // Refresh hero on profile page
        const na = document.getElementById('profilePageAvatar'); if (na) na.textContent = (first[0]||'U').toUpperCase();
        const nn = document.getElementById('profilePageName');   if (nn) nn.textContent = first + ' ' + last;
        const ne = document.getElementById('profilePageEmail');  if (ne) ne.textContent = email;
        showSuc('Profile updated successfully!');
        showToast('Profile updated!', 'success');
      } else {
        showErr(data.error || 'Failed to update profile.');
      }
    })
    .catch(() => {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Changes'; }
      showErr('Network error. Please try again.');
    });
}

function saveProfilePassword(e) {
  e.preventDefault();
  if (!currentUser) return;

  const errEl = document.getElementById('profilePwdError');
  const sucEl = document.getElementById('profilePwdSuccess');
  const showErr = (msg) => { const sp = errEl?.querySelector('span'); if(sp) sp.textContent = msg; errEl?.classList.remove('hidden'); sucEl?.classList.add('hidden'); };
  const showSuc = (msg) => { const sp = sucEl?.querySelector('span'); if(sp) sp.textContent = msg; sucEl?.classList.remove('hidden'); errEl?.classList.add('hidden'); };
  errEl?.classList.add('hidden');
  sucEl?.classList.add('hidden');

  const currentPwd = document.getElementById('profileCurrentPwd').value;
  const newPwd     = document.getElementById('profileNewPwd').value;
  const confirmPwd = document.getElementById('profileConfirmPwd').value;

  if (!currentPwd) return showErr('Current password is required.');
  if (!newPwd || newPwd.length < 6) return showErr('New password must be at least 6 characters.');
  if (newPwd !== confirmPwd) return showErr('New passwords do not match.');

  const fd = new FormData();
  fd.append('action', 'changePassword');
  fd.append('id', currentUser.id);
  fd.append('role', currentUser.role);
  fd.append('currentPassword', currentPwd);
  fd.append('newPassword', newPwd);

  const btn = e.target.querySelector('button[type=submit]');
  if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating…'; }

  fetch('/api', { method: 'POST', body: fd })
    .then(r => r.json())
    .then(data => {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-lock"></i> Update Password'; }
      if (data.success) {
        document.getElementById('profileCurrentPwd').value = '';
        document.getElementById('profileNewPwd').value      = '';
        document.getElementById('profileConfirmPwd').value  = '';
        showSuc('Password changed successfully!');
        showToast('Password updated!', 'success');
      } else {
        showErr(data.error || 'Failed to change password.');
      }
    })
    .catch(() => {
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-lock"></i> Update Password'; }
      showErr('Network error. Please try again.');
    });
}

// ========== HOTEL CARDS ==========
function renderHotelCardList(h) {
  const rooms = (DB.get('rooms') || []).filter(r => String(r.hotelId) === String(h.id) && r.available);
  const minPrice = rooms.length ? Math.min(...rooms.map(r => r.price)) : h.price;
  return `
  <div class="hotel-card bg-white rounded-lg overflow-hidden border border-gray-200 cursor-pointer flex flex-col sm:flex-row" onclick="openHotelModal('${h.id}')">
    <div class="card-img-wrap">
      <img src="${h.image}" alt="${h.name}" class="w-full h-full object-cover" loading="lazy" style="min-height:180px;max-height:220px;" />
    </div>
    <div class="flex-1 p-4 flex flex-col justify-between">
      <div>
        <div class="flex items-start justify-between gap-2 mb-1">
          <div>
            <h3 class="font-bold text-bk-blue text-base hover:underline leading-snug">${h.name}</h3>
            <p class="text-xs text-gray-500 flex items-center gap-1 mt-0.5"><i class="fa-solid fa-location-dot text-bk-blue text-xs"></i>${h.location}</p>
          </div>
          <div class="flex-shrink-0 text-right">
            <div class="flex items-center gap-1 mb-0.5">
              <div class="rating-box">${h.rating}</div>
              <div class="text-left">
                <p class="text-xs font-bold text-gray-800">${ratingLabel(h.rating)}</p>
                <p class="text-xs text-gray-400">${h.reviews?.toLocaleString() || 0} reviews</p>
              </div>
            </div>
          </div>
        </div>
        <div class="flex items-center gap-1 mb-2">${starsHTML(h.stars)}<span class="text-xs text-gray-400 ml-1">${h.category || 'Hotel'}</span></div>
        <div class="flex flex-wrap gap-1 mb-3">${(h.amenities || []).slice(0, 4).map(a => `<span class="tag text-xs">${a}</span>`).join('')}</div>
        <div class="flex items-center gap-1 text-xs text-green-700 font-semibold"><i class="fa-solid fa-circle-check text-green-500"></i> Free cancellation</div>
      </div>
      <div class="flex items-end justify-between mt-3 pt-3 border-t border-gray-100">
        <div class="text-xs text-gray-400">Includes taxes and fees</div>
        <div class="text-right">
          ${minPrice > 0
      ? `<div class="text-2xl font-black text-gray-900">$${minPrice}</div><div class="text-xs text-gray-500">per night</div>`
      : `<div class="text-sm font-semibold text-gray-400 italic">No rooms available</div>`
    }
          <button class="btn-bk px-4 py-2 rounded text-xs font-bold mt-1" onclick="event.stopPropagation(); openHotelModal('${h.id}')">See availability</button>
        </div>
      </div>
    </div>
  </div>`;
}

function renderFeaturedHotels() {
  const allApproved = (DB.get('hotels') || []).filter(h => h.status === 'approved');
  const featured = allApproved.slice(0, 6);
  document.getElementById('featuredHotels').innerHTML = featured.length
    ? featured.map(h => renderHotelCardList(h)).join('')
    : '<p class="text-gray-400 text-sm col-span-3 text-center py-8">No hotels available yet.</p>';

  // Dynamically render city chips from actual hotel cities in DB
  const cities = [...new Set(allApproved.map(h => h.city).filter(Boolean))];
  const chipContainer = document.getElementById('cityChips');
  if (chipContainer) {
    chipContainer.innerHTML =
      cities.map(c => `<div class="dest-chip" onclick="filterByCity('${c}')"><i class="fa-solid fa-location-dot text-bk-blue text-xs"></i>${c}</div>`).join('') +
      `<div class="dest-chip" onclick="clearSearch()"><i class="fa-solid fa-magnifying-glass text-bk-blue text-xs"></i>All Hotels</div>`;
  }

  // Dynamically render destination cards
  const destContainer = document.getElementById('destCards');
  if (destContainer) {
    // Get up to 4 unique cities and use the first hotel's image for the card
    const destCardsHtml = cities.slice(0, 4).map(city => {
      const firstHotelInCity = allApproved.find(h => h.city === city);
      const bgImage = firstHotelInCity && firstHotelInCity.image ? firstHotelInCity.image : 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?w=400&q=80';
      const country = firstHotelInCity && firstHotelInCity.country ? firstHotelInCity.country : '';
      return `
        <div class="relative rounded-lg overflow-hidden cursor-pointer group h-36" onclick="filterByCity('${city}')">
          <img src="${bgImage}" alt="${city} hotels" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy"/>
          <div class="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent flex items-end p-3">
            <div><p class="text-white font-bold text-sm">${city}</p><p class="text-gray-300 text-xs">${country}</p></div>
          </div>
        </div>
      `;
    }).join('');

    destContainer.innerHTML = destCardsHtml || '<p class="text-gray-400 text-sm col-span-4 text-center py-4">No destinations available yet.</p>';
  }
}

function clearSearch() {
  document.getElementById('searchDest').value = '';
  const sd2 = document.getElementById('searchDest2');
  if (sd2) sd2.value = '';
  searchHotels(true); // bypass validation — show all hotels
}

// ========== SEARCH ==========
function showSearchError(msg, isSearchPage) {
  const elId = isSearchPage ? 'searchError2' : 'searchError';
  const msgId = isSearchPage ? 'searchErrorMsg2' : 'searchErrorMsg';
  const el = document.getElementById(elId);
  const msgEl = document.getElementById(msgId);
  if (el && msgEl) {
    msgEl.textContent = msg;
    el.style.display = 'flex';
    setTimeout(() => { el.style.display = 'none'; }, 4000);
  }
}

function searchHotels(skipValidation = false) {
  const isSearchPage = document.getElementById('searchView').classList.contains('active');

  const dest = isSearchPage
    ? document.getElementById('searchDest2')?.value.trim().toLowerCase() || ''
    : document.getElementById('searchDest')?.value.trim().toLowerCase() || '';

  // Validate: location is required (skip when called programmatically)
  if (!skipValidation && !dest) {
    showSearchError('Please enter a destination or hotel name to search.', isSearchPage);
    const inputId = isSearchPage ? 'searchDest2' : 'searchDest';
    const input = document.getElementById(inputId);
    if (input) { input.focus(); input.classList.add('border-red-400'); setTimeout(() => input.classList.remove('border-red-400'), 3000); }
    return;
  }

  // Validate: if dates are entered, check-out must be after check-in
  const ciId = isSearchPage ? 'searchCheckin2' : 'searchCheckin';
  const coId = isSearchPage ? 'searchCheckout2' : 'searchCheckout';
  const ci = document.getElementById(ciId)?.value;
  const co = document.getElementById(coId)?.value;
  if (!skipValidation && ci && co && new Date(co) <= new Date(ci)) {
    showSearchError('Check-out date must be after check-in date.', isSearchPage);
    return;
  }

  let hotels = (DB.get('hotels') || []).filter(h => h.status === 'approved');
  if (dest) hotels = hotels.filter(h =>
    h.name.toLowerCase().includes(dest) ||
    (h.location && h.location.toLowerCase().includes(dest)) ||
    (h.city && h.city.toLowerCase().includes(dest)) ||
    (h.country && h.country.toLowerCase().includes(dest))
  );

  const guestsVal = isSearchPage
    ? parseInt(document.getElementById('searchGuests2')?.value || 2)
    : parseInt(document.getElementById('searchGuests')?.value || 2);


  const searchIn = ci ? new Date(ci).getTime() : 0;
  const searchOut = co ? new Date(co).getTime() : 0;

  const rooms = DB.get('rooms') || [];
  const bookings = DB.get('bookings') || [];

  hotels = hotels.filter(h => {
    const hRooms = rooms.filter(r => {
      if (String(r.hotelId) !== String(h.id) || !r.available || parseInt(r.capacity) < guestsVal) return false;
      
      if (searchIn && searchOut) {
        const roomBookings = bookings.filter(b => b.roomId === r.id && (b.status === 'pending' || b.status === 'confirmed'));
        for (const b of roomBookings) {
          const bIn = new Date(b.checkIn).getTime();
          const bOut = new Date(b.checkOut).getTime();
          if (searchIn < bOut && searchOut > bIn) {
            return false;
          }
        }
      }
      return true;
    });
    return hRooms.length > 0;
  });

  searchCache = hotels;
  document.getElementById('searchTitle').textContent = dest ? `Hotels in ${dest.charAt(0).toUpperCase() + dest.slice(1)}` : 'All Hotels';
  document.getElementById('searchSubtitle').textContent = `${hotels.length} properties found`;

  // Sync the inputs so they always match each other across pages
  if (isSearchPage) {
    if (document.getElementById('searchDest')) document.getElementById('searchDest').value = document.getElementById('searchDest2').value;
    if (document.getElementById('searchGuests')) document.getElementById('searchGuests').value = document.getElementById('searchGuests2').value;
  } else {
    if (document.getElementById('searchDest2')) document.getElementById('searchDest2').value = document.getElementById('searchDest').value;
    if (document.getElementById('searchGuests2')) document.getElementById('searchGuests2').value = document.getElementById('searchGuests').value;
  }
  ['filterPrice', 'filterRating', 'filterSort'].forEach(id => { const el = document.getElementById(id); if (el) el.value = id === 'filterSort' ? 'recommended' : ''; });
  showView('searchView');
  renderSearchResults();
}

function filterByCity(city) {
  // Set BOTH inputs so whichever page is active gets the right value
  const sd = document.getElementById('searchDest');
  const sd2 = document.getElementById('searchDest2');
  if (sd) sd.value = city;
  if (sd2) sd2.value = city;
  searchHotels();
}

function filterByCityBroad(city) {
  // Alias kept for backward compat
  filterByCity(city);
}

function renderSearchResults() {
  let hotels = [...searchCache];
  const maxP = parseFloat(document.getElementById('filterPrice')?.value) || Infinity;
  const minR = parseFloat(document.getElementById('filterRating')?.value) || 0;
  const sort = document.getElementById('filterSort')?.value || 'recommended';
  if (maxP < Infinity) hotels = hotels.filter(h => h.price <= maxP);
  if (minR > 0) hotels = hotels.filter(h => h.rating >= minR);
  if (sort === 'price_asc') hotels.sort((a, b) => a.price - b.price);
  else if (sort === 'price_desc') hotels.sort((a, b) => b.price - a.price);
  else if (sort === 'rating') hotels.sort((a, b) => b.rating - a.rating);
  document.getElementById('searchSubtitle').textContent = `${hotels.length} properties found`;
  const c = document.getElementById('searchResults');
  const n = document.getElementById('noResults');
  if (!hotels.length) { c.innerHTML = ''; n.classList.remove('hidden'); return; }
  n.classList.add('hidden');
  c.innerHTML = hotels.map(h => renderHotelCardList(h)).join('');
}

// ========== HOTEL MODAL ==========
function openHotelModal(hotelId) {
  currentHotelId = hotelId;
  const h = (DB.get('hotels') || []).find(h => String(h.id) === String(hotelId));
  if (!h) return;
  const rooms = (DB.get('rooms') || []).filter(r => String(r.hotelId) === String(hotelId) && r.available && r.status !== 'maintenance');
  document.getElementById('hotelModalContent').innerHTML = `
    <div>
      <div class="relative h-56 md:h-64">
        <img src="${h.image}" alt="${h.name}" class="w-full h-full object-cover" />
        <button onclick="closeModal('hotelModal')" class="absolute top-3 right-3 w-9 h-9 bg-white/90 hover:bg-white rounded-full flex items-center justify-center text-gray-700 shadow font-bold text-lg">&#x2715;</button>
        <div class="absolute bottom-3 left-3 flex items-center gap-2">
          <div class="rating-box text-base">${h.rating}</div>
          <span class="bg-white/90 text-gray-700 text-xs font-bold px-2 py-1 rounded">${ratingLabel(h.rating)}</span>
        </div>
      </div>
      <div class="p-6">
        <div class="flex items-start justify-between gap-4 mb-3">
          <div>
            <h2 class="text-xl font-black text-gray-900">${h.name}</h2>
            <p class="text-gray-500 flex items-center gap-1 text-sm mt-0.5"><i class="fa-solid fa-location-dot text-bk-blue"></i>${h.location}</p>
            <div class="flex items-center gap-1 mt-1">${starsHTML(h.stars)}<span class="text-xs text-gray-400 ml-1">${h.stars}-star ${h.category || 'hotel'}</span></div>
          </div>
          <div class="text-right flex-shrink-0">
            <p class="text-2xl font-black text-gray-900">from $${h.price}</p>
            <p class="text-xs text-gray-400">per night</p>
          </div>
        </div>
        <p class="text-gray-600 text-sm leading-relaxed mb-4">${h.description}</p>
        <div class="mb-4">
          <h4 class="font-bold text-gray-800 text-sm mb-2">Facilities</h4>
          <div class="flex flex-wrap gap-1">${(h.amenities || []).map(a => `<span class="tag"><i class="fa-solid fa-check text-green-500 mr-1 text-xs"></i>${a}</span>`).join('')}</div>
        </div>
        <div class="mb-5">
          <h4 class="font-bold text-gray-800 text-sm mb-2">Room types</h4>
          <div class="space-y-2">
            ${rooms.length ? rooms.map(r => `
              <div class="flex items-center justify-between border border-gray-200 rounded p-3 hover:border-bk-blue transition-colors">
                <div>
                  <p class="font-bold text-gray-800 text-sm">${r.type}</p>
                  <p class="text-xs text-gray-500">${r.size} · ${r.beds} · Up to ${r.capacity} guests</p>
                </div>
                <div class="text-right">
                  <p class="font-black text-gray-900 text-base">$${r.price}</p>
                  <p class="text-xs text-gray-400">/night</p>
                </div>
              </div>`).join('') : '<p class="text-sm text-gray-400 text-center py-4 border border-dashed border-gray-200 rounded">No available rooms</p>'}
          </div>
        </div>
        ${rooms.length ? `<button onclick="openBookingModal('${h.id}')" class="btn-gold w-full py-3 rounded text-sm font-black flex items-center justify-center gap-2"><i class="fa-solid fa-calendar-plus"></i>I'll reserve</button>` : ''}
      </div>
    </div>`;
  openModal('hotelModal');
}

// ========== BOOKING ==========
function openBookingModal(hotelId) {
  if (!currentUser) { closeModal('hotelModal'); showView('loginView'); return; }
  if (currentUser.role !== 'user') { showToast('Only guest accounts can book hotels', 'error'); return; }
  const h = (DB.get('hotels') || []).find(h => h.id === hotelId);
  if (!h || h.status !== 'approved') { showToast('This hotel is not available for booking.', 'error'); return; }
  const rooms = (DB.get('rooms') || []).filter(r => r.hotelId === hotelId && r.available && r.status !== 'maintenance');
  if (!rooms.length) { showToast('No rooms available', 'error'); return; }
  document.getElementById('bookingHotelName').textContent = h.name;
  document.getElementById('bookRoom').innerHTML = rooms.map(r => `<option value="${r.id}" data-price="${r.price}">${r.type} — $${r.price}/night</option>`).join('');
  const ci = document.getElementById('searchCheckin').value || new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const co = document.getElementById('searchCheckout').value || new Date(Date.now() + 3 * 86400000).toISOString().split('T')[0];
  document.getElementById('bookCheckin').value = ci;
  document.getElementById('bookCheckout').value = co;
  document.getElementById('bookingError').classList.add('hidden');
  updateBookingPrice();
  closeModal('hotelModal');
  openModal('bookingModal');
}

function updateBookingPrice() {
  const sel = document.getElementById('bookRoom');
  const opt = sel?.options[sel.selectedIndex];
  const price = opt ? parseFloat(opt.getAttribute('data-price')) || 0 : 0;
  const nights = nightsBetween(document.getElementById('bookCheckin')?.value, document.getElementById('bookCheckout')?.value);
  if (document.getElementById('bookPricePerNight')) document.getElementById('bookPricePerNight').textContent = '$' + price;
  if (document.getElementById('bookNights')) document.getElementById('bookNights').textContent = nights;
  if (document.getElementById('bookTotal')) document.getElementById('bookTotal').textContent = '$' + (price * nights).toFixed(0);
}

document.addEventListener('change', e => {
  if (['bookCheckin', 'bookCheckout', 'bookRoom'].includes(e.target.id)) updateBookingPrice();
});

async function confirmBooking(e) {
  e.preventDefault();
  const ci = document.getElementById('bookCheckin').value;
  const co = document.getElementById('bookCheckout').value;
  const errEl = document.getElementById('bookingError');
  if (!ci || !co) { errEl.textContent = 'Please select dates'; errEl.classList.remove('hidden'); return; }
  if (nightsBetween(ci, co) < 1) { errEl.textContent = 'Check-out must be after check-in'; errEl.classList.remove('hidden'); return; }
  errEl.classList.add('hidden');
  const roomId = document.getElementById('bookRoom').value;
  const guests = parseInt(document.getElementById('bookGuests').value) || 2;
  const special = document.getElementById('bookSpecial').value;
  const room = (DB.get('rooms') || []).find(r => r.id === roomId);

  if (room && guests > parseInt(room.capacity)) {
    errEl.textContent = `This room can only accommodate up to ${room.capacity} guests.`;
    errEl.classList.remove('hidden');
    return;
  }

  const total = room ? room.price * nightsBetween(ci, co) : 0;
  const formData = new FormData();
  formData.append('action', 'createBooking');
  formData.append('userId', currentUser.id);
  formData.append('hotelId', currentHotelId);
  formData.append('roomId', roomId);
  formData.append('checkIn', ci);
  formData.append('checkOut', co);
  formData.append('guests', guests);
  formData.append('total', total);
  formData.append('specialReq', special);

  try {
    const res = await fetch('/api', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      await initData();
      closeModal('bookingModal');
      showToast('Booking confirmed! View it in My Bookings.');
    } else {
      errEl.textContent = data.error || 'Failed to create booking';
      errEl.classList.remove('hidden');
    }
  } catch (err) {
    errEl.textContent = 'Server error occurred.';
    errEl.classList.remove('hidden');
  }
}

// ========== MY BOOKINGS ==========
function renderMyBookings() {
  if (!currentUser) return;
  const bookings = (DB.get('bookings') || []).filter(b => b.userId === currentUser.id).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const hotels = DB.get('hotels') || [];
  const rooms = DB.get('rooms') || [];
  const el = document.getElementById('myBookingsList');
  const noEl = document.getElementById('noBookings');
  if (!bookings.length) { el.innerHTML = ''; noEl.classList.remove('hidden'); return; }
  noEl.classList.add('hidden');
  el.innerHTML = bookings.map(b => {
    const h = hotels.find(h => h.id === b.hotelId) || { name: 'Unknown', image: '', location: '' };
    const r = rooms.find(r => r.id === b.roomId) || { type: 'Room' };
    const nights = nightsBetween(b.checkIn, b.checkOut);
    return `
    <div class="bg-white rounded-lg border border-gray-200 overflow-hidden">
      <div class="flex flex-col sm:flex-row">
        <div style="width:180px;min-width:180px;height:140px;" class="w-full sm:w-auto">
          <img src="${h.image}" alt="${h.name}" class="w-full h-full object-cover" loading="lazy"/>
        </div>
        <div class="flex-1 p-4">
          <div class="flex items-start justify-between gap-2 mb-2">
            <div>
              <h3 class="font-bold text-bk-blue text-base">${h.name}</h3>
              <p class="text-xs text-gray-500">${h.location}</p>
            </div>
            <span class="text-xs font-bold px-3 py-1 rounded-full ${badgeClass(b.status)} capitalize flex-shrink-0">${b.status}</span>
          </div>
          <div class="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm mb-3">
            <div><p class="text-gray-400 text-xs">Room</p><p class="font-semibold text-gray-800 text-xs">${r.type}</p></div>
            <div><p class="text-gray-400 text-xs">Check-in</p><p class="font-semibold text-gray-800 text-xs">${formatDate(b.checkIn)}</p></div>
            <div><p class="text-gray-400 text-xs">Check-out</p><p class="font-semibold text-gray-800 text-xs">${formatDate(b.checkOut)}</p></div>
            <div><p class="text-gray-400 text-xs">Guests</p><p class="font-semibold text-gray-800 text-xs">${b.guests}</p></div>
          </div>
          <div class="flex items-center justify-between border-t border-gray-100 pt-2">
            <div><span class="text-xs text-gray-400">${nights} night${nights > 1 ? 's' : ''} total</span><span class="font-black text-gray-900 text-lg ml-2">$${b.total}</span></div>
            ${['pending', 'confirmed'].includes(b.status) ? `<button onclick="cancelBooking('${b.id}','${b.status}')" class="text-xs text-red-600 border border-red-200 hover:bg-red-50 px-3 py-1.5 rounded font-semibold transition-colors">Cancel</button>` : ''}
          </div>
        </div>
      </div>
    </div>`;
  }).join('');
}

function cancelBooking(id, status) {
  if (status === 'confirmed') {
    // Confirmed booking → ask for reason, save to Cancellation history
    showCancelReasonModal(id);
  } else {
    // Pending booking → simple confirm, no reason, no history record
    showConfirm('Cancel booking', 'Cancel this pending booking? Since it\'s not yet confirmed, no cancellation record will be kept.', () => {
      const fd = new FormData();
      fd.append('action', 'updateBookingStatus');
      fd.append('id', id);
      fd.append('status', 'cancelled');
      fd.append('skipCancellationRecord', '1');
      fetch('/api', { method: 'POST', body: fd })
        .then(r => r.json()).then(d => {
          if (d.success) { initData().then(() => { renderMyBookings(); showToast('Booking cancelled'); }); }
          else { showToast('Failed to cancel booking', 'error'); }
        });
    });
  }
}

function showCancelReasonModal(bookingId) {
  const presetReasons = [
    'Change of plans',
    'Found a better price',
    'Duplicate booking',
    'Medical emergency',
    'Weather / travel disruption',
    'Hotel not meeting expectations',
    'Other'
  ];
  document.getElementById('hotelModalContent').innerHTML = `
    <div class="p-6">
      <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-black text-gray-900">Cancel Booking</h2>
        <button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button>
      </div>
      <p class="text-sm text-gray-500 mb-4">Please select a reason for cancellation:</p>
      <div class="space-y-2 mb-4">
        ${presetReasons.map((r, i) => `
          <label class="flex items-center gap-3 p-3 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-50 transition-colors">
            <input type="radio" name="cancelReason" value="${r}" id="cr${i}" class="w-4 h-4 accent-bk-blue" ${i === 0 ? 'checked' : ''} onchange="document.getElementById('cancelOtherBox').classList.toggle('hidden', this.value !== 'Other')">
            <span class="text-sm text-gray-700 font-medium">${r}</span>
          </label>`).join('')}
      </div>
      <div id="cancelOtherBox" class="hidden mb-4">
        <label class="block text-xs font-bold text-gray-700 mb-1">Please describe your reason *</label>
        <textarea id="cancelOtherText" rows="3" placeholder="Tell us more about your reason..." class="w-full px-3 py-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:border-bk-blue"></textarea>
      </div>
      <div class="bg-yellow-50 border border-yellow-200 rounded p-3 text-xs text-yellow-800 mb-4">
        <i class="fa-solid fa-triangle-exclamation mr-1"></i> This action cannot be undone. Your booking will be permanently cancelled.
      </div>
      <div class="flex gap-3">
        <button onclick="closeModal('hotelModal')" class="flex-1 px-4 py-2.5 border border-gray-300 rounded text-sm font-semibold text-gray-700 hover:bg-gray-50">Keep Booking</button>
        <button onclick="submitCancelBooking('${bookingId}')" class="flex-1 px-4 py-2.5 bg-red-500 text-white rounded text-sm font-bold hover:bg-red-600"><i class="fa-solid fa-ban mr-1"></i>Confirm Cancel</button>
      </div>
    </div>`;
  openModal('hotelModal');
}

function submitCancelBooking(id) {
  const selected = document.querySelector('input[name="cancelReason"]:checked');
  let reason = selected ? selected.value : '';
  if (reason === 'Other') {
    const custom = document.getElementById('cancelOtherText').value.trim();
    if (!custom) { document.getElementById('cancelOtherText').classList.add('border-red-400'); document.getElementById('cancelOtherText').focus(); return; }
    reason = custom;
  }
  const formData = new FormData();
  formData.append('action', 'updateBookingStatus');
  formData.append('id', id);
  formData.append('status', 'cancelled');
  formData.append('reason', reason);
  fetch('/api', { method: 'POST', body: formData })
    .then(r => r.json()).then(d => {
      if (d.success) { closeModal('hotelModal'); initData().then(() => { renderMyBookings(); showToast('Booking cancelled'); }); }
      else { showToast('Failed to cancel booking', 'error'); }
    });
}

// ========== ADMIN ==========
let currentAdminTab = 'overview';
function adminTab(tab) {
  currentAdminTab = tab;
  document.querySelectorAll('#adminView .sidebar-link').forEach(b => b.classList.remove('active'));
  const tabs = ['overview', 'hotels', 'rooms', 'users', 'staff', 'managers', 'bookings', 'cancellations'];
  const links = document.querySelectorAll('#adminView .sidebar-link');
  const idx = tabs.indexOf(tab);
  if (links[idx]) links[idx].classList.add('active');
  renderAdminContent();
}

function renderAdminContent() {
  const el = document.getElementById('adminContent');
  const users = DB.get('users') || [], hotels = DB.get('hotels') || [], rooms = DB.get('rooms') || [], bookings = DB.get('bookings') || [], cancellations = DB.get('cancellations') || [];
  if (currentAdminTab === 'overview') {
    const totalRev = bookings.filter(b => b.status !== 'cancelled').reduce((s, b) => s + b.total, 0);
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-1">Overview</h2>
      <p class="text-gray-400 text-sm mb-6">Platform management</p>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        ${adminStat('fa-hotel', 'Hotels', hotels.length, 'text-bk-blue')}
        ${adminStat('fa-users', 'Users', users.filter(u => u.role === 'user').length, 'text-green-600')}
        ${adminStat('fa-calendar-check', 'Bookings', bookings.length, 'text-purple-600')}
        ${adminStat('fa-dollar-sign', 'Revenue', '$' + totalRev.toLocaleString(), 'text-bk-gold')}
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div class="bg-white rounded-lg border border-gray-200 p-5">
          <h3 class="font-bold text-gray-800 mb-4 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-yellow-400 inline-block"></span> Pending Hotel Approvals</h3>
          ${hotels.filter(h => h.status === 'pending').map(h => `
            <div class="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
              <div><p class="font-semibold text-gray-800 text-sm">${h.name}</p><p class="text-xs text-gray-400">${h.location}</p></div>
              <div class="flex gap-2">
                <button onclick="approveHotel('${h.id}')" class="text-xs bg-green-500 text-white px-3 py-1.5 rounded font-semibold hover:bg-green-600">Approve</button>
                <button onclick="rejectHotel('${h.id}')" class="text-xs bg-red-500 text-white px-3 py-1.5 rounded font-semibold hover:bg-red-600">Reject</button>
              </div>
            </div>`).join('') || '<p class="text-sm text-gray-400 text-center py-6">No pending approvals</p>'}
        </div>
        <div class="bg-white rounded-lg border border-gray-200 p-5">
          <h3 class="font-bold text-gray-800 mb-4 flex items-center gap-2"><span class="w-2 h-2 rounded-full bg-bk-blue inline-block"></span> Recent Bookings</h3>
          ${bookings.slice(-5).reverse().map(b => {
      const h = hotels.find(x => x.id === b.hotelId) || {}; const u = users.find(x => x.id === b.userId) || {}; return `
            <div class="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
              <div><p class="font-semibold text-gray-800 text-sm">${h.name || '—'}</p><p class="text-xs text-gray-400">${u.firstName || ''} ${u.lastName || ''}</p></div>
              <div class="text-right"><span class="text-xs font-bold px-2 py-1 rounded-full ${badgeClass(b.status)}">${b.status}</span><p class="text-xs text-gray-500 mt-0.5">$${b.total}</p></div>
            </div>`;
    }).join('')}
        </div>
      </div>
    </div>`;
  }
  else if (currentAdminTab === 'hotels') {
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-5">Hotel Management</h2>
      <p class="text-xs text-gray-400 -mt-3 mb-5">Hotel owners manage their own properties. Admin can approve, reject, or remove violations.</p>
      <div class="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        <table class="w-full min-w-[700px]">
          <thead class="bg-gray-50 border-b border-gray-200">
            <tr>${['Hotel', 'Location', 'Owner', 'Price/night', 'Status', 'Actions'].map(h => `<th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">${h}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${hotels.map(h => {
      const own = users.find(u => u.id === h.ownerId) || {}; return `
              <tr class="table-row border-b border-gray-100">
                <td class="px-4 py-3"><div class="flex items-center gap-3"><img src="${h.image}" alt="${h.name}" class="w-10 h-10 rounded object-cover" loading="lazy"/><div><p class="font-bold text-gray-800 text-sm">${h.name}</p><div class="flex gap-0.5">${starsHTML(h.stars)}</div></div></div></td>
                <td class="px-4 py-3 text-sm text-gray-600">${h.location}</td>
                <td class="px-4 py-3 text-sm text-gray-600">${own.firstName || ''} ${own.lastName || ''}</td>
                <td class="px-4 py-3 text-sm font-bold text-bk-blue">$${h.price}</td>
                <td class="px-4 py-3"><span class="text-xs font-bold px-2 py-1 rounded-full ${badgeClass(h.status)} capitalize">${h.status}</span></td>
                <td class="px-4 py-3">
                  <div class="flex gap-1.5 flex-wrap">
                    ${h.status === 'pending' ? `<button onclick="approveHotel('${h.id}')" class="text-xs bg-green-500 text-white px-2 py-1 rounded font-semibold hover:bg-green-600">Approve</button><button onclick="rejectHotel('${h.id}')" class="text-xs bg-red-500 text-white px-2 py-1 rounded font-semibold hover:bg-red-600">Reject</button>` : ''}
                    ${h.status === 'approved' ? `<button onclick="rejectHotel('${h.id}')" class="text-xs border border-orange-200 text-orange-500 px-2 py-1 rounded font-semibold hover:bg-orange-50">Deactivate</button>` : ''}
                    ${h.status === 'rejected' ? `<button onclick="approveHotel('${h.id}')" class="text-xs border border-green-200 text-green-600 px-2 py-1 rounded font-semibold hover:bg-green-50">Reactivate</button>` : ''}
                  </div>
                </td>
              </tr>`;
    }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
  }
  else if (currentAdminTab === 'rooms') {
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-1">Room Inventory</h2>
      <p class="text-xs text-gray-400 mb-5">Read-only view. Hotel owners manage their own rooms.</p>
      <div class="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        <table class="w-full min-w-[640px]">
          <thead class="bg-gray-50 border-b border-gray-200"><tr>${['Room', 'Hotel', 'Price', 'Capacity', 'Status', 'Assigned Staff', 'Actions'].map(h => `<th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">${h}</th>`).join('')}</tr></thead>
          <tbody>
            ${rooms.map(r => {
      const h = hotels.find(h => h.id === r.hotelId) || {}; const staff = (r.assignedStaff || []).map(sid => { const s = users.find(u => u.id === sid) || {}; return s.firstName + ' ' + s.lastName; }).join(', ') || '—'; return `
              <tr class="table-row border-b border-gray-100">
                <td class="px-4 py-3"><p class="font-bold text-gray-800 text-sm">${r.type}</p><p class="text-xs text-gray-400">${r.size || ''}</p></td>
                <td class="px-4 py-3 text-sm text-gray-600">${h.name || '—'}</td>
                <td class="px-4 py-3 text-sm font-bold text-bk-blue">$${r.price}/night</td>
                <td class="px-4 py-3 text-sm text-gray-600">${r.capacity} guests</td>
                <td class="px-4 py-3"><span class="text-xs font-bold px-2 py-1 rounded-full ${r.status === 'available' ? 'badge-approved' : (r.status === 'maintenance' ? 'badge-rejected bg-orange-100 text-orange-700' : 'badge-rejected')} capitalize">${r.status || 'available'}</span></td>
                <td class="px-4 py-3 text-sm text-gray-600">${staff}</td>
                <td class="px-4 py-3">
                  ${r.status === 'available' ? `<button onclick="adminToggleRoomStatus('${r.id}', 'maintenance')" class="text-xs border border-orange-200 text-orange-500 px-2 py-1 rounded font-semibold hover:bg-orange-50">Deactivate</button>` : `<button onclick="adminToggleRoomStatus('${r.id}', 'available')" class="text-xs border border-green-200 text-green-600 px-2 py-1 rounded font-semibold hover:bg-green-50">Activate</button>`}
                </td>
              </tr>`;
    }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
  }
  else if (currentAdminTab === 'users') {
    el.innerHTML = `<div class="animate-fade"><div class="flex items-center justify-between mb-5"><h2 class="text-2xl font-black text-gray-900">Registered Users</h2></div>${renderUserTable(users.filter(u => u.role === 'user'), 'user', hotels)}</div>`;
  }
  else if (currentAdminTab === 'staff') {
    el.innerHTML = `<div class="animate-fade"><div class="flex items-center justify-between mb-5"><h2 class="text-2xl font-black text-gray-900">Hotel Staff</h2></div>${renderUserTable(users.filter(u => u.role === 'staff'), 'staff', hotels)}</div>`;
  }
  else if (currentAdminTab === 'managers') {
    el.innerHTML = `<div class="animate-fade"><div class="flex items-center justify-between mb-5"><h2 class="text-2xl font-black text-gray-900">Hotel Managers / Owners</h2></div>${renderUserTable(users.filter(u => u.role === 'hotel_owner'), 'hotel_owner', hotels)}</div>`;
  }
  else if (currentAdminTab === 'bookings') {
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-5">All Bookings</h2>
      <div class="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        <table class="w-full min-w-[820px]">
          <thead class="bg-gray-50 border-b border-gray-200"><tr>${['Booking ID', 'Hotel', 'Guest', 'Dates', 'Total', 'Status'].map(h => `<th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">${h}</th>`).join('')}</tr></thead>
          <tbody>
            ${bookings.map(b => {
      const h = hotels.find(x => x.id === b.hotelId) || {}; const u = users.find(x => x.id === b.userId) || {}; return `
              <tr class="table-row border-b border-gray-100">
                <td class="px-4 py-3 text-xs text-gray-400 font-mono">#${b.id}</td>
                <td class="px-4 py-3 text-sm font-semibold text-gray-800">${h.name || '—'}</td>
                <td class="px-4 py-3 text-sm text-gray-600">${u.firstName || ''} ${u.lastName || ''}</td>
                <td class="px-4 py-3 text-xs text-gray-600">${formatDate(b.checkIn)} → ${formatDate(b.checkOut)}</td>
                <td class="px-4 py-3 text-sm font-black text-gray-900">$${b.total}</td>
                <td class="px-4 py-3">
                  <span class="text-xs font-bold px-2 py-1 rounded-full ${badgeClass(b.status)} capitalize">${b.status}</span>
                </td>
              </tr>`;
    }).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
  }
  else if (currentAdminTab === 'cancellations') {
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-1">Cancellation History</h2>
      <p class="text-gray-400 text-sm mb-5">All cancelled bookings across the platform</p>
      ${renderCancellationTable(cancellations, users, hotels, rooms, true)}
    </div>`;
  }
}

function adminStat(icon, label, value, color) {
  return `<div class="bg-white rounded-lg border border-gray-200 p-5">
    <div class="flex items-center gap-3 mb-2"><i class="fa-solid ${icon} ${color} text-xl"></i><span class="text-sm text-gray-500 font-medium">${label}</span></div>
    <p class="text-3xl font-black text-gray-900">${value}</p>
  </div>`;
}

function renderCancellationTable(cancellations, users, hotels, rooms, showHotel = false) {
  if (!cancellations.length) return '<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center"><i class="fa-solid fa-calendar-xmark text-4xl text-gray-200 mb-3"></i><h3 class="text-lg font-bold text-gray-500">No cancellations yet</h3></div>';
  const cols = showHotel ? ['Cancel ID', 'Hotel', 'Guest', 'Room', 'Dates', 'Refund', 'Reason', 'Cancelled On'] : ['Cancel ID', 'Hotel', 'Guest', 'Dates', 'Refund', 'Reason', 'Cancelled On'];
  return `<div class="bg-white rounded-lg border border-gray-200 overflow-x-auto">
    <table class="w-full min-w-[800px]">
      <thead class="bg-gray-50 border-b border-gray-200"><tr>${cols.map(h => `<th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">${h}</th>`).join('')}</tr></thead>
      <tbody>
        ${cancellations.map(c => {
    const u = users.find(x => x.id === c.userId) || {};
    const h = hotels.find(x => x.id === c.hotelId) || {};
    const r = rooms.find(x => x.id === c.roomId) || {};
    return `<tr class="table-row border-b border-gray-100">
            <td class="px-4 py-3 text-xs text-gray-400 font-mono">#${c.id}</td>
            ${showHotel ? `<td class="px-4 py-3 text-sm font-semibold text-gray-800">${h.name || '—'}</td>` : ''}
            <td class="px-4 py-3"><p class="text-sm font-semibold text-gray-800">${u.firstName || ''} ${u.lastName || ''}</p><p class="text-xs text-gray-400">${u.email || ''}</p></td>
            ${showHotel ? `<td class="px-4 py-3 text-sm text-gray-600">${r.type || '—'}</td>` : ''}
            <td class="px-4 py-3 text-xs text-gray-600">${formatDate(c.checkIn)} → ${formatDate(c.checkOut)}</td>
            <td class="px-4 py-3 text-sm font-black text-red-500">-$${c.refund.toLocaleString()}</td>
            <td class="px-4 py-3 text-xs text-gray-500 max-w-[160px]">${c.reason || '<span class="text-gray-300 italic">No reason given</span>'}</td>
            <td class="px-4 py-3 text-xs text-gray-400">${formatDate(c.cancelledAt)}</td>
          </tr>`;
  }).join('')}
      </tbody>
    </table>
  </div>`;
}

function renderUserTable(usersArr, role, hotels = []) {
  if (!usersArr.length) return '<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center text-gray-400 text-sm">No users found</div>';
  return `<div class="bg-white rounded-lg border border-gray-200 overflow-x-auto">
    <table class="w-full min-w-[620px]">
      <thead class="bg-gray-50 border-b border-gray-200"><tr>
        <th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">User</th>
        <th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Email</th>
        <th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Phone</th>
        ${['staff', 'hotel_owner'].includes(role) ? '<th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Hotel</th>' : ''}
        <th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Joined</th>
        <th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Status</th>
        <th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">Actions</th>
      </tr></thead>
      <tbody>
        ${usersArr.map(u => {
    const hotel = hotels.find(h => h.ownerId === u.id || h.id === u.hotelId) || {}; return `
          <tr class="table-row border-b border-gray-100">
            <td class="px-4 py-3"><div class="flex items-center gap-3"><div class="w-8 h-8 rounded-full bg-bk-navy text-white flex items-center justify-center font-bold text-sm flex-shrink-0">${avatarLetter(u)}</div><p class="font-semibold text-gray-800 text-sm">${u.firstName} ${u.lastName}</p></div></td>
            <td class="px-4 py-3 text-sm text-gray-600">${u.email}</td>
            <td class="px-4 py-3 text-sm text-gray-600">${u.phone || '—'}</td>
            ${['staff', 'hotel_owner'].includes(role) ? `<td class="px-4 py-3 text-sm text-gray-600">${hotel.name || '—'}</td>` : ''}
            <td class="px-4 py-3 text-xs text-gray-400">${formatDate(u.createdAt)}</td>
            <td class="px-4 py-3"><span class="text-xs font-bold px-2 py-1 rounded-full ${u.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'} capitalize">${u.status || 'active'}</span></td>
            <td class="px-4 py-3">
              ${u.status === 'active' ? `<button onclick="adminToggleUserStatus('${u.id}', '${u.role}', 'Inactive')" class="text-xs border border-orange-200 text-orange-500 px-2 py-1 rounded font-semibold hover:bg-orange-50">Deactivate</button>` : `<button onclick="adminToggleUserStatus('${u.id}', '${u.role}', 'Active')" class="text-xs border border-green-200 text-green-600 px-2 py-1 rounded font-semibold hover:bg-green-50">Activate</button>`}
            </td>
          </tr>`;
  }).join('')}
      </tbody>
    </table>
  </div>`;
}

function approveHotel(id) {
  const hotels = DB.get('hotels') || [], h = hotels.find(h => h.id === id);
  if (!h) return;
  showConfirm('Approve hotel', `Approve "${h.name}"?`, () => {
    const fd = new FormData(); fd.append('action', 'updateHotelStatus'); fd.append('id', id); fd.append('status', 'Approved');
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderAdminContent(); renderFeaturedHotels(); showToast('Hotel approved!'); }); } else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}

function rejectHotel(id) {
  const hotels = DB.get('hotels') || [], h = hotels.find(h => h.id === id);
  if (!h) return;
  showConfirm('Reject hotel', `Reject "${h.name}"?`, () => {
    const fd = new FormData(); fd.append('action', 'updateHotelStatus'); fd.append('id', id); fd.append('status', 'Rejected');
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderAdminContent(); renderFeaturedHotels(); showToast('Hotel rejected', 'error'); }); } else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}

function adminToggleUserStatus(id, role, status) {
  const fd = new FormData(); fd.append('action', 'updateUserStatus'); fd.append('id', id); fd.append('type', role); fd.append('status', status);
  fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
    if (d.success) { initData().then(() => { renderAdminContent(); showToast(`User marked as ${status}`); }); } else { showToast(d.error || 'Failed', 'error'); }
  });
}

function adminToggleRoomStatus(id, status) {
  const fd = new FormData(); fd.append('action', 'updateRoomStatus'); fd.append('id', id); fd.append('status', status);
  fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
    if (d.success) { initData().then(() => { renderAdminContent(); showToast(`Room marked as ${status}`); }); } else { showToast(d.error || 'Failed', 'error'); }
  });
}

function adminDeleteUser(userId, userRole) {
  showConfirm('Remove user', 'Remove this user from the platform?', () => {
    const fd = new FormData(); fd.append('action', 'deleteUser'); fd.append('id', userId); fd.append('type', userRole || 'user');
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderAdminContent(); showToast('User removed'); }); } else { showToast(d.error || 'Failed to delete', 'error'); }
    });
  });
}

// ========== ADMIN HOTEL CRUD ==========
function _hotelFormHTML(h, ownerOpts) {
  const isEdit = !!h;
  return `
    <div id="adminHotelErr" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
    <form onsubmit="adminSaveHotel(event,'${isEdit ? h.id : ''}')" class="space-y-3" enctype="multipart/form-data">
      <div class="grid grid-cols-2 gap-3">
        <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Hotel Name *</label><input id="ahName" required value="${isEdit ? h.name : ''}" placeholder="Grand Hotel Manila" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">City *</label><input id="ahCity" required value="${isEdit ? h.city : ''}" placeholder="Manila" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Country *</label><input id="ahCountry" required value="${isEdit ? (h.location.split(', ').pop() || 'Philippines') : 'Philippines'}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Stars</label><select id="ahStars" class="w-full px-3 py-2 border border-gray-300 rounded text-sm">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${isEdit && h.stars === n ? 'selected' : ''}>${n} Star${n > 1 ? 's' : ''}</option>`).join('')}</select></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Type</label><select id="ahType" class="w-full px-3 py-2 border border-gray-300 rounded text-sm">${['Hotel', 'Resort', 'Inn', 'Lodge', 'Boutique', 'Hostel'].map(t => `<option ${isEdit && h.category === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Owner</label><select id="ahOwner" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"><option value="">— No Owner —</option>${ownerOpts}</select></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Status</label><select id="ahStatus" class="w-full px-3 py-2 border border-gray-300 rounded text-sm">${['pending', 'approved', 'rejected'].map(s => `<option value="${s}" ${isEdit && h.status === s ? 'selected' : ''}>${s.charAt(0).toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
        <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Description</label><textarea id="ahDesc" rows="2" placeholder="Describe the property…" class="w-full px-3 py-2 border border-gray-300 rounded text-sm resize-none">${isEdit ? h.description : ''}</textarea></div>
        <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Amenities (comma separated)</label><input id="ahAmenities" value="${isEdit ? (h.amenities || []).join(', ') : ''}" placeholder="Free WiFi, Pool, Gym" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Photo <span class="text-gray-400 font-normal">(optional)</span></label><input id="ahImg" type="file" accept="image/*" class="w-full text-sm text-gray-500 border border-gray-300 rounded px-3 py-1.5"/></div>
      </div>
      <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">${isEdit ? 'Save Changes' : 'Add Hotel'}</button>
    </form>`;
}

function adminAddHotel() {
  const users = DB.get('users') || [];
  const ownerOpts = users.filter(u => u.role === 'hotel_owner').map(u => `<option value="${u.id}">${u.firstName} ${u.lastName}</option>`).join('');
  document.getElementById('hotelModalContent').innerHTML = `<div class="p-6"><div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">Add New Hotel</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>${_hotelFormHTML(null, ownerOpts)}</div>`;
  openModal('hotelModal');
}

function adminEditHotel(id) {
  const h = (DB.get('hotels') || []).find(h => h.id === id);
  const users = DB.get('users') || [];
  const ownerOpts = users.filter(u => u.role === 'hotel_owner').map(u => `<option value="${u.id}" ${u.id === h.ownerId ? 'selected' : ''}>${u.firstName} ${u.lastName}</option>`).join('');
  if (!h) return;
  document.getElementById('hotelModalContent').innerHTML = `<div class="p-6"><div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">Edit Hotel</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>${_hotelFormHTML(h, ownerOpts)}</div>`;
  openModal('hotelModal');
}

async function adminSaveHotel(e, id) {
  e.preventDefault();
  const errEl = document.getElementById('adminHotelErr');
  const fd = new FormData();
  fd.append('action', id ? 'updateHotel' : 'registerHotel');
  if (id) fd.append('id', id);
  fd.append('name', document.getElementById('ahName').value.trim());
  fd.append('city', document.getElementById('ahCity').value.trim());
  fd.append('country', document.getElementById('ahCountry').value.trim());
  fd.append('description', document.getElementById('ahDesc').value.trim());
  fd.append('stars', document.getElementById('ahStars').value);
  fd.append('type', document.getElementById('ahType').value);
  fd.append('amenities', document.getElementById('ahAmenities').value);
  fd.append('ownerId', document.getElementById('ahOwner').value);
  if (id) fd.append('status', document.getElementById('ahStatus').value);
  const imgFile = document.getElementById('ahImg').files[0];
  if (imgFile) fd.append('hotelImage', imgFile);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) {
      // If editing and status changed, also update status
      if (id) {
        const stFd = new FormData(); stFd.append('action', 'updateHotelStatus'); stFd.append('id', id); stFd.append('status', document.getElementById('ahStatus').value.charAt(0).toUpperCase() + document.getElementById('ahStatus').value.slice(1));
        await fetch('/api', { method: 'POST', body: stFd });
      }
      await initData(); closeModal('hotelModal'); renderAdminContent(); renderFeaturedHotels();
      showToast(id ? 'Hotel updated!' : 'Hotel added!');
    } else { errEl.textContent = data.error || 'Failed'; errEl.classList.remove('hidden'); }
  } catch (err) { errEl.textContent = 'Server error'; errEl.classList.remove('hidden'); }
}

function adminDeleteHotel(id) {
  const h = (DB.get('hotels') || []).find(h => h.id === id);
  if (!h) return;
  showConfirm('Delete Hotel', `Permanently delete "${h.name}"? This cannot be undone.`, () => {
    const fd = new FormData(); fd.append('action', 'deleteHotel'); fd.append('id', id);
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderAdminContent(); renderFeaturedHotels(); showToast('Hotel deleted'); }); } else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}

// ========== ADMIN ROOM CRUD ==========
function adminEditRoom(id) {
  const r = (DB.get('rooms') || []).find(r => r.id === id);
  if (!r) return;
  document.getElementById('hotelModalContent').innerHTML = `
    <div class="p-6">
      <div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">Edit Room</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>
      <div id="adminRoomErr" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
      <form onsubmit="adminSaveRoom(event,'${id}')" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Room Type *</label><input id="arType" required value="${r.type}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Price/Night *</label><input id="arPrice" type="number" required min="1" value="${r.price}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Capacity</label><select id="arCap" class="w-full px-3 py-2 border border-gray-300 rounded text-sm">${[1, 2, 3, 4, 6, 8].map(n => `<option value="${n}" ${r.capacity === n ? 'selected' : ''}>${n} Guest${n > 1 ? 's' : ''}</option>`).join('')}</select></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Status</label><select id="arStatus" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"><option value="available" ${r.available ? 'selected' : ''}>Available</option><option value="occupied" ${!r.available ? 'selected' : ''}>Occupied</option></select></div>
        </div>
        <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">Save Changes</button>
      </form>
    </div>`;
  openModal('hotelModal');
}

async function adminSaveRoom(e, id) {
  e.preventDefault();
  const errEl = document.getElementById('adminRoomErr');
  const fd = new FormData();
  fd.append('action', 'updateRoom'); fd.append('id', id);
  fd.append('type', document.getElementById('arType').value.trim());
  fd.append('price', document.getElementById('arPrice').value);
  fd.append('capacity', document.getElementById('arCap').value);
  fd.append('status', document.getElementById('arStatus').value);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) { await initData(); closeModal('hotelModal'); renderAdminContent(); showToast('Room updated!'); }
    else { errEl.textContent = data.error || 'Failed'; errEl.classList.remove('hidden'); }
  } catch (err) { errEl.textContent = 'Server error'; errEl.classList.remove('hidden'); }
}

function adminDeleteRoom(id) {
  showConfirm('Delete Room', 'Permanently delete this room?', () => {
    const fd = new FormData(); fd.append('action', 'deleteRoom'); fd.append('id', id);
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderAdminContent(); showToast('Room deleted'); }); } else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}

// ========== ADMIN USER CRUD ==========
function _userFormHTML(u, role, hotels) {
  const isEdit = !!u;
  const hotelOpts = hotels.map(h => `<option value="${h.id}" ${isEdit && u.hotelId === h.id ? 'selected' : ''}>${h.name}</option>`).join('');
  return `
    <div id="adminUserErr" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
    <form onsubmit="adminSaveUser(event,'${isEdit ? u.id : ''}','${role}')" class="space-y-3">
      <div class="grid grid-cols-2 gap-3">
        <div><label class="block text-xs font-bold text-gray-700 mb-1">First Name *</label><input id="auFirst" required value="${isEdit ? u.firstName : ''}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Last Name *</label><input id="auLast" required value="${isEdit ? u.lastName : ''}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Email *</label><input id="auEmail" type="email" required value="${isEdit ? u.email : ''}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Phone</label><input id="auPhone" value="${isEdit ? (u.phone || '') : ''}" placeholder="09XXXXXXXXX" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-xs font-bold text-gray-700 mb-1">Country</label><input id="auCountry" value="${isEdit ? 'Philippines' : 'Philippines'}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        ${role === 'staff' ? `<div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Assign to Hotel</label><select id="auHotel" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"><option value="">— None —</option>${hotelOpts}</select></div>` : ''}
        ${!isEdit ? `<div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Password *</label><input id="auPw" type="password" required minlength="6" placeholder="Min 6 characters" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>` : ''}
      </div>
      <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">${isEdit ? 'Save Changes' : 'Create Account'}</button>
    </form>`;
}

function adminAddUserModal(role) {
  const hotels = DB.get('hotels') || [];
  const labels = { user: 'Add New User', staff: 'Add Staff Member', hotel_owner: 'Add Hotel Owner/Manager' };
  document.getElementById('hotelModalContent').innerHTML = `<div class="p-6"><div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">${labels[role] || 'Add User'}</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>${_userFormHTML(null, role, hotels)}</div>`;
  openModal('hotelModal');
}

function adminEditUser(id, role) {
  const u = (DB.get('users') || []).find(u => u.id === id);
  const hotels = DB.get('hotels') || [];
  const labels = { user: 'Edit User', staff: 'Edit Staff Member', hotel_owner: 'Edit Hotel Owner', admin: 'Edit Admin' };
  if (!u) return;
  document.getElementById('hotelModalContent').innerHTML = `<div class="p-6"><div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">${labels[role] || 'Edit User'}</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>${_userFormHTML(u, role, hotels)}</div>`;
  openModal('hotelModal');
}

async function adminSaveUser(e, id, role) {
  e.preventDefault();
  const errEl = document.getElementById('adminUserErr');
  const fd = new FormData();
  const first = document.getElementById('auFirst').value.trim();
  const last = document.getElementById('auLast').value.trim();
  const email = document.getElementById('auEmail').value.trim();
  const phone = document.getElementById('auPhone').value.trim() || '09000000000';
  const country = document.getElementById('auCountry')?.value.trim() || 'Philippines';
  const hotelId = document.getElementById('auHotel')?.value || '';

  if (id) {
    // Edit existing
    const actionMap = { user: 'updateUser', staff: 'updateStaff', hotel_owner: 'updateHotelOwner' };
    fd.append('action', actionMap[role] || 'updateUser');
    fd.append('id', id);
    fd.append('fname', first); fd.append('lname', last);
    fd.append('email', email); fd.append('phone', phone);
    if (role === 'staff') fd.append('hotelId', hotelId);
  } else {
    // Create new
    fd.append('action', 'adminCreateUser');
    fd.append('role', role);
    fd.append('fname', first); fd.append('lname', last);
    fd.append('email', email); fd.append('phone', phone);
    fd.append('country', country);
    fd.append('password', document.getElementById('auPw').value);
    if (role === 'staff') fd.append('hotelId', hotelId);
  }

  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) { await initData(); closeModal('hotelModal'); renderAdminContent(); showToast(id ? 'User updated!' : 'User created!'); }
    else { errEl.textContent = data.error || 'Failed'; errEl.classList.remove('hidden'); }
  } catch (err) { errEl.textContent = 'Server error'; errEl.classList.remove('hidden'); }
}

// ========== ADMIN BOOKING CRUD ==========
function adminUpdateBookingStatus(id, status) {
  const fd = new FormData(); fd.append('action', 'updateBookingStatus'); fd.append('id', id); fd.append('status', status);
  fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
    if (d.success) { initData().then(() => { renderAdminContent(); showToast('Booking status updated!'); }); } else { showToast(d.error || 'Failed', 'error'); }
  });
}

function adminDeleteBooking(id) {
  showConfirm('Delete Booking', 'Permanently delete this booking record?', () => {
    const fd = new FormData(); fd.append('action', 'deleteBooking'); fd.append('id', id);
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderAdminContent(); showToast('Booking deleted'); }); } else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}


let currentOwnerTab = 'overview';
function ownerTab(tab) {
  currentOwnerTab = tab;
  document.querySelectorAll('#ownerView .sidebar-link').forEach(b => b.classList.remove('active'));
  const tabs = ['overview', 'myhotels', 'rooms', 'staff', 'bookings', 'cancellations', 'register'];
  const links = document.querySelectorAll('#ownerView .sidebar-link');
  const idx = tabs.indexOf(tab);
  if (links[idx]) links[idx].classList.add('active');
  renderOwnerContent();
}

function renderOwnerContent() {
  if (!currentUser) return;
  const el = document.getElementById('ownerContent');
  const allHotels = DB.get('hotels') || [], allRooms = DB.get('rooms') || [], allUsers = DB.get('users') || [], allBookings = DB.get('bookings') || [];
  const myHotels = allHotels.filter(h => h.ownerId === currentUser.id);
  const myHotelIds = myHotels.map(h => h.id);
  const myRooms = allRooms.filter(r => myHotelIds.includes(r.hotelId));
  const myBookings = allBookings.filter(b => myHotelIds.includes(b.hotelId));
  const myStaff = allUsers.filter(u => u.role === 'staff' && u.hotelId && myHotelIds.includes(u.hotelId));

  if (currentOwnerTab === 'overview') {
    const totalRev = myBookings.filter(b => b.status !== 'cancelled').reduce((s, b) => s + b.total, 0);
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-1">Hotel Overview</h2>
      <p class="text-gray-400 text-sm mb-5">Welcome back, ${currentUser.firstName}!</p>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        ${adminStat('fa-hotel', 'My Hotels', myHotels.length, 'text-bk-blue')}
        ${adminStat('fa-door-open', 'Rooms', myRooms.length, 'text-purple-600')}
        ${adminStat('fa-id-badge', 'Staff', myStaff.length, 'text-green-600')}
        ${adminStat('fa-dollar-sign', 'Revenue', '$' + totalRev.toLocaleString(), 'text-bk-gold')}
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div class="bg-white rounded-lg border border-gray-200 p-5">
          <h3 class="font-bold text-gray-800 mb-4">My Hotels</h3>
          ${myHotels.map(h => `
            <div class="flex items-center gap-3 py-3 border-b border-gray-100 last:border-0">
              <img src="${h.image}" alt="${h.name}" class="w-12 h-12 rounded object-cover" loading="lazy"/>
              <div class="flex-1"><p class="font-bold text-gray-800 text-sm">${h.name}</p><p class="text-xs text-gray-400">${h.location}</p></div>
              <span class="text-xs font-bold px-2 py-1 rounded-full ${badgeClass(h.status)}">${h.status}</span>
            </div>`).join('') || '<p class="text-sm text-gray-400 text-center py-6">No hotels yet. <button onclick="ownerTab(\'register\')" class="link-blue font-semibold">Register one</button></p>'}
        </div>
        <div class="bg-white rounded-lg border border-gray-200 p-5">
          <h3 class="font-bold text-gray-800 mb-4">Recent Bookings</h3>
          ${myBookings.slice(-5).reverse().map(b => {
      const h = allHotels.find(x => x.id === b.hotelId) || {}; const u = allUsers.find(x => x.id === b.userId) || {}; return `
            <div class="flex items-center justify-between py-3 border-b border-gray-100 last:border-0">
              <div><p class="font-semibold text-gray-800 text-sm">${u.firstName || ''} ${u.lastName || ''}</p><p class="text-xs text-gray-400">${h.name || ''}</p></div>
              <div class="text-right"><span class="text-xs font-bold px-2 py-1 rounded-full ${badgeClass(b.status)}">${b.status}</span><p class="text-xs font-bold text-bk-blue mt-0.5">$${b.total}</p></div>
            </div>`;
    }).join('') || '<p class="text-sm text-gray-400 text-center py-6">No bookings yet</p>'}
        </div>
      </div>
    </div>`;
  }
  else if (currentOwnerTab === 'myhotels') {
    el.innerHTML = `<div class="animate-fade">
      <div class="flex items-center justify-between mb-5">
        <h2 class="text-2xl font-black text-gray-900">My Hotels</h2>
        <button onclick="ownerTab('register')" class="btn-bk px-4 py-2 rounded text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-plus"></i> Register Hotel</button>
      </div>
      ${myHotels.length ? `<div class="space-y-4">${myHotels.map(h => `
        <div class="bg-white rounded-lg border border-gray-200 overflow-hidden flex flex-col sm:flex-row">
          <div class="w-full sm:w-48 h-32 flex-shrink-0"><img src="${h.image}" alt="${h.name}" class="w-full h-full object-cover" loading="lazy"/></div>
          <div class="flex-1 p-4 flex flex-col justify-between">
            <div>
              <div class="flex items-start justify-between"><h3 class="font-bold text-gray-900">${h.name}</h3><span class="text-xs font-bold px-2 py-1 rounded-full ${badgeClass(h.status)} capitalize">${h.status}</span></div>
              <p class="text-xs text-gray-500 mt-0.5">${h.location}</p>
            </div>
            <div class="flex items-center justify-between mt-2">
              <span class="text-sm font-black text-gray-900">from $${h.price}/night</span>
              <div class="flex gap-2">
                <button onclick="ownerEditHotel('${h.id}')" class="text-xs border border-blue-200 text-blue-600 px-3 py-1.5 rounded font-bold hover:bg-blue-50"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
                <button onclick="ownerTab('rooms')" class="text-xs btn-bk px-3 py-1.5 rounded font-bold">Manage Rooms</button>
                <button onclick="ownerDeleteHotel('${h.id}')" class="text-xs border border-red-200 text-red-500 px-3 py-1.5 rounded font-bold hover:bg-red-50"><i class="fa-solid fa-trash mr-1"></i>Delete</button>
              </div>
            </div>
          </div>
        </div>`).join('')}</div>` : `<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center"><h3 class="text-lg font-bold text-gray-500 mb-3">No hotels yet</h3><button onclick="ownerTab('register')" class="btn-bk px-6 py-2 rounded text-sm font-bold">Register Your First Hotel</button></div>`}
    </div>`;
  }
  else if (currentOwnerTab === 'rooms') {
    el.innerHTML = `<div class="animate-fade">
      <div class="flex items-center justify-between mb-5">
        <h2 class="text-2xl font-black text-gray-900">Room Management</h2>
        ${myHotels.length ? `<button onclick="openAddRoomModal()" class="btn-bk px-4 py-2 rounded text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-plus"></i> Add Room</button>` : ''}
      </div>
      ${myRooms.length ? `<div class="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        <table class="w-full min-w-[680px]">
          <thead class="bg-gray-50 border-b border-gray-200"><tr>${['Room', 'Hotel', 'Price', 'Capacity', 'Status', 'Actions'].map(h => `<th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">${h}</th>`).join('')}</tr></thead>
          <tbody>
            ${myRooms.map(r => {
      const h = allHotels.find(h => h.id === r.hotelId) || {}; return `
              <tr class="table-row border-b border-gray-100">
                <td class="px-4 py-3"><p class="font-bold text-gray-800 text-sm">${r.type}</p><p class="text-xs text-gray-400">${r.size || ''} · ${r.beds || ''}</p></td>
                <td class="px-4 py-3 text-sm text-gray-600">${h.name || '—'}</td>
                <td class="px-4 py-3 text-sm font-bold text-bk-blue">$${r.price}/night</td>
                <td class="px-4 py-3 text-sm text-gray-600">${r.capacity} guests</td>
                <td class="px-4 py-3"><span class="text-xs font-bold px-2 py-1 rounded-full ${r.available ? 'badge-approved' : 'badge-rejected'}">${r.available ? 'Available' : 'Occupied'}</span></td>
                <td class="px-4 py-3">
                  <div class="flex gap-1.5">
                    <button onclick="ownerEditRoom('${r.id}')" class="text-xs border border-blue-200 text-blue-600 px-2 py-1 rounded font-semibold hover:bg-blue-50">Edit</button>
                    <button onclick="ownerDeleteRoom('${r.id}')" class="text-xs border border-red-200 text-red-500 px-2 py-1 rounded font-semibold hover:bg-red-50">Delete</button>
                  </div>
                </td>
              </tr>`;
    }).join('')}
          </tbody>
        </table>
      </div>`: `<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center"><h3 class="text-lg font-bold text-gray-500 mb-3">No rooms yet</h3>${myHotels.length ? `<button onclick="openAddRoomModal()" class="btn-bk px-6 py-2 rounded text-sm font-bold">Add First Room</button>` : '<p class="text-sm text-gray-400">Register a hotel first</p>'}</div>`}
    </div>`;
  }
  else if (currentOwnerTab === 'staff') {
    el.innerHTML = `<div class="animate-fade">
      <div class="flex items-center justify-between mb-5">
        <h2 class="text-2xl font-black text-gray-900">My Staff</h2>
        ${myHotels.length ? `<button onclick="openAddStaffModal()" class="btn-bk px-4 py-2 rounded text-sm font-bold flex items-center gap-2"><i class="fa-solid fa-user-plus"></i> Add Staff</button>` : ''}
      </div>
      ${myStaff.length ? `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        ${myStaff.map(s => {
      const hotel = allHotels.find(h => h.id === s.hotelId) || {}; const assignedRooms = (s.assignedRooms || []).map(rid => (allRooms.find(r => r.id === rid) || {}).type || rid); return `
          <div class="bg-white rounded-lg border border-gray-200 p-4">
            <div class="flex items-center gap-3 mb-3">
              <div class="w-11 h-11 rounded-full bg-bk-navy text-white flex items-center justify-center font-bold text-lg">${avatarLetter(s)}</div>
              <div class="flex-1"><p class="font-bold text-gray-800">${s.firstName} ${s.lastName}</p><p class="text-xs text-gray-400">${s.email}</p></div>
            </div>
            <div class="space-y-1.5 text-sm mb-3">
              <div class="flex items-center gap-2 text-gray-600"><i class="fa-solid fa-hotel w-4 text-gray-400 text-xs"></i>${hotel.name || 'Unassigned'}</div>
              <div class="flex items-start gap-2 text-gray-600"><i class="fa-solid fa-door-open w-4 text-gray-400 text-xs mt-0.5"></i><span class="text-xs">${assignedRooms.length ? assignedRooms.join(', ') : 'No rooms assigned'}</span></div>
            </div>
            <select class="w-full text-xs border border-gray-200 rounded px-2 py-1.5 text-gray-700 mb-2" onchange="assignStaffToHotel('${s.id}',this.value)">
              <option value="">Move to hotel…</option>
              ${myHotels.map(h => `<option value="${h.id}" ${s.hotelId === h.id ? 'selected' : ''}>${h.name}</option>`).join('')}
            </select>
            <div class="flex gap-2">
              <button onclick="ownerEditStaff('${s.id}')" class="flex-1 text-xs border border-blue-200 text-blue-600 px-2 py-1.5 rounded font-semibold hover:bg-blue-50"><i class="fa-solid fa-pen-to-square mr-1"></i>Edit</button>
              <button onclick="ownerDeleteStaff('${s.id}')" class="flex-1 text-xs border border-red-200 text-red-500 px-2 py-1.5 rounded font-semibold hover:bg-red-50"><i class="fa-solid fa-trash mr-1"></i>Remove</button>
            </div>
          </div>`;
    }).join('')}
      </div>`: `<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center"><h3 class="text-lg font-bold text-gray-500 mb-3">No staff yet</h3>${myHotels.length ? `<button onclick="openAddStaffModal()" class="btn-bk px-6 py-2 rounded text-sm font-bold">Add First Staff Member</button>` : '<p class="text-sm text-gray-400">Register a hotel first</p>'}</div>`}
    </div>`;
  }
  else if (currentOwnerTab === 'bookings') {
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-5">Hotel Bookings</h2>
      ${myBookings.length ? `<div class="bg-white rounded-lg border border-gray-200 overflow-x-auto">
        <table class="w-full min-w-[700px]">
          <thead class="bg-gray-50 border-b border-gray-200"><tr>${['Guest', 'Hotel/Room', 'Dates', 'Total', 'Status'].map(h => `<th class="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase">${h}</th>`).join('')}</tr></thead>
          <tbody>
            ${myBookings.map(b => {
      const h = allHotels.find(x => x.id === b.hotelId) || {}; const u = allUsers.find(x => x.id === b.userId) || {}; const r = allRooms.find(x => x.id === b.roomId) || {}; return `
              <tr class="table-row border-b border-gray-100">
                <td class="px-4 py-3"><p class="font-semibold text-gray-800 text-sm">${u.firstName || ''} ${u.lastName || ''}</p><p class="text-xs text-gray-400">${u.email || ''}</p></td>
                <td class="px-4 py-3"><p class="text-sm font-semibold text-gray-800">${h.name || '—'}</p><p class="text-xs text-gray-400">${r.type || '—'}</p></td>
                <td class="px-4 py-3">
                  <div class="text-xs text-gray-600">${formatDate(b.checkIn)} → ${formatDate(b.checkOut)}</div>
                  ${b.actualCheckIn ? `<div class="text-[10px] text-green-600 mt-1">IN: ${new Date(b.actualCheckIn).toLocaleString()}</div>` : ''}
                  ${b.actualCheckOut ? `<div class="text-[10px] text-blue-600">OUT: ${new Date(b.actualCheckOut).toLocaleString()}</div>` : ''}
                </td>
                <td class="px-4 py-3 text-sm font-black text-gray-900">$${b.total}</td>
                <td class="px-4 py-3">
                  <span class="text-xs font-bold px-2 py-1 rounded-full ${badgeClass(b.status)} capitalize">${b.status}</span>
                </td>
              </tr>`;
    }).join('')}
          </tbody>
        </table>
      </div>`: `<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center"><h3 class="text-lg font-bold text-gray-500">No bookings yet</h3></div>`}
    </div>`;
  }
  else if (currentOwnerTab === 'cancellations') {
    const allCancellations = DB.get('cancellations') || [];
    const myCancellations = allCancellations.filter(c => myHotelIds.includes(c.hotelId));
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-1">Cancellation History</h2>
      <p class="text-gray-400 text-sm mb-5">Cancelled bookings across your properties</p>
      ${renderCancellationTable(myCancellations, allUsers, myHotels, allRooms, true)}
    </div>`;
  }
  else if (currentOwnerTab === 'register') {
    el.innerHTML = `<div class="animate-fade max-w-2xl">
      <h2 class="text-2xl font-black text-gray-900 mb-1">Register New Property</h2>
      <p class="text-gray-400 text-sm mb-5">Submit your property for review</p>
      <div id="regHotelError" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
      <div id="regHotelSuccess" class="hidden bg-green-50 border border-green-200 text-green-700 text-sm rounded px-4 py-3 mb-4"></div>
      <form onsubmit="registerHotel(event)" class="bg-white rounded-lg border border-gray-200 p-6 space-y-4">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div class="md:col-span-2">
            <label class="block text-sm font-bold text-gray-700 mb-1">Property Name *</label>
            <input id="regHotelName" type="text" required placeholder="e.g. Grand Hotel Manila" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm" />
          </div>
          <div>
            <label class="block text-sm font-bold text-gray-700 mb-1">City *</label>
            <input id="regHotelCity" type="text" required placeholder="Manila" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm" />
          </div>
          <div>
            <label class="block text-sm font-bold text-gray-700 mb-1">Country *</label>
            <input id="regHotelCountry" type="text" required placeholder="Philippines" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm" />
          </div>
          <div>
            <label class="block text-sm font-bold text-gray-700 mb-1">Star Rating *</label>
            <select id="regHotelStars" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm">
              <option value="1">1 Star</option><option value="2">2 Stars</option><option value="3">3 Stars</option><option value="4">4 Stars</option><option value="5">5 Stars</option>
            </select>
          </div>
          <div>
            <label class="block text-sm font-bold text-gray-700 mb-1">Property Type *</label>
            <select id="regHotelCat" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm">
              <option>Hotel</option><option>Resort</option><option>Inn</option><option>Lodge</option><option>Boutique</option><option>Hostel</option>
            </select>
          </div>
          <div class="md:col-span-2">
            <label class="block text-sm font-bold text-gray-700 mb-1">Property Photo <span class="text-gray-400 font-normal text-xs">(optional · JPG, PNG, WEBP)</span></label>
            <label id="regHotelImgLabel" for="regHotelImg" class="flex flex-col items-center justify-center w-full h-36 border-2 border-dashed border-gray-300 rounded-lg cursor-pointer bg-gray-50 hover:bg-gray-100 transition relative overflow-hidden">
              <div id="regHotelImgPlaceholder" class="flex flex-col items-center gap-1 text-gray-400">
                <i class="fa-solid fa-cloud-arrow-up text-2xl"></i>
                <span class="text-xs font-medium">Click to upload photo</span>
                <span class="text-[10px]">JPG, PNG, WEBP up to 5MB</span>
              </div>
              <img id="regHotelImgPreview" src="" alt="" class="hidden absolute inset-0 w-full h-full object-cover rounded-lg" />
              <input id="regHotelImg" type="file" accept="image/jpeg,image/png,image/webp,image/gif" class="hidden" onchange="previewHotelImg(this)" />
            </label>
            <p id="regHotelImgName" class="text-xs text-gray-500 mt-1"></p>
          </div>
          <div class="md:col-span-2">
            <label class="block text-sm font-bold text-gray-700 mb-1">Description *</label>
            <textarea id="regHotelDesc" required rows="3" placeholder="Describe your property…" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm resize-none"></textarea>
          </div>
          <div class="md:col-span-2">
            <label class="block text-sm font-bold text-gray-700 mb-1">Facilities (comma separated)</label>
            <input id="regHotelAmenities" type="text" placeholder="Free WiFi, Pool, Gym, Restaurant" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm" />
          </div>
        </div>
        <div class="bg-blue-50 border border-blue-100 rounded p-3 text-xs text-bk-blue">
          <i class="fa-solid fa-circle-info mr-1"></i> Your property will be reviewed within 1-2 business days before going live.
        </div>
        <button type="submit" class="btn-bk w-full py-3 rounded text-sm font-bold flex items-center justify-center gap-2">
          <i class="fa-solid fa-paper-plane"></i> Submit Property
        </button>
      </form>
    </div>`;
  }
}

function previewHotelImg(input) {
  const preview = document.getElementById('regHotelImgPreview');
  const placeholder = document.getElementById('regHotelImgPlaceholder');
  const nameEl = document.getElementById('regHotelImgName');
  const file = input.files[0];
  if (!file) return;
  nameEl.textContent = file.name + ' (' + (file.size / 1024).toFixed(1) + ' KB)';
  const reader = new FileReader();
  reader.onload = e => {
    preview.src = e.target.result;
    preview.classList.remove('hidden');
    if (placeholder) placeholder.classList.add('hidden');
  };
  reader.readAsDataURL(file);
}

async function registerHotel(e) {
  e.preventDefault();
  const name = document.getElementById('regHotelName').value.trim();
  const city = document.getElementById('regHotelCity').value.trim();
  const country = document.getElementById('regHotelCountry').value.trim();
  const stars = parseInt(document.getElementById('regHotelStars').value);
  const cat = document.getElementById('regHotelCat').value;
  const imgInput = document.getElementById('regHotelImg');
  const desc = document.getElementById('regHotelDesc').value.trim();
  const amenities = document.getElementById('regHotelAmenities').value.split(',').map(a => a.trim()).filter(Boolean).join(',');
  const errEl = document.getElementById('regHotelError');
  const sucEl = document.getElementById('regHotelSuccess');
  const fd = new FormData();
  fd.append('action', 'registerHotel');
  fd.append('name', name);
  fd.append('city', city);
  fd.append('country', country);
  fd.append('description', desc);
  fd.append('ownerId', currentUser.id);
  fd.append('stars', stars);
  fd.append('type', cat);
  fd.append('amenities', amenities);
  if (imgInput.files && imgInput.files[0]) fd.append('hotelImage', imgInput.files[0]);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) {
      await initData();
      sucEl.textContent = 'Property submitted! Check "My Hotels" to track status.';
      sucEl.classList.remove('hidden');
      errEl.classList.add('hidden');
      setTimeout(() => ownerTab('myhotels'), 2000);
    } else {
      errEl.textContent = data.error || 'Failed to register hotel';
      errEl.classList.remove('hidden');
    }
  } catch (err) {
    console.error('registerHotel error:', err);
    errEl.textContent = 'Error: ' + err.message;
    errEl.classList.remove('hidden');
  }
}

function openAddRoomModal() {
  const myHotels = (DB.get('hotels') || []).filter(h => h.ownerId === currentUser.id && h.status === 'approved');
  if (!myHotels.length) { showToast('No approved hotels available yet', 'info'); return; }
  const hotelOpts = myHotels.map(h => `<option value="${h.id}">${h.name}</option>`).join('');
  document.getElementById('hotelModalContent').innerHTML = `
    <div class="p-6">
      <div class="flex items-center justify-between mb-5">
        <h2 class="text-xl font-black text-gray-900">Add New Room</h2>
        <button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button>
      </div>
      <form onsubmit="addRoom(event)" class="space-y-4">
        <div><label class="block text-sm font-bold text-gray-700 mb-1">Hotel</label><select id="addRoomHotel" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm">${hotelOpts}</select></div>
        <div class="grid grid-cols-2 gap-3">
          <div><label class="block text-sm font-bold text-gray-700 mb-1">Room Type *</label><input id="addRoomType" type="text" required placeholder="Deluxe Room" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-sm font-bold text-gray-700 mb-1">Price/Night *</label><input id="addRoomPrice" type="number" required min="1" placeholder="200" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-sm font-bold text-gray-700 mb-1">Capacity *</label><select id="addRoomCap" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"><option value="1">1 Guest</option><option value="2">2 Guests</option><option value="3">3 Guests</option><option value="4">4 Guests</option><option value="6">6 Guests</option></select></div>
          <div><label class="block text-sm font-bold text-gray-700 mb-1">Size</label><input id="addRoomSize" type="text" placeholder="35 sqm" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
        </div>
        <div><label class="block text-sm font-bold text-gray-700 mb-1">Bed Type</label><input id="addRoomBeds" type="text" placeholder="1 King Bed" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
        <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">Add Room</button>
      </form>
    </div>`;
  openModal('hotelModal');
}

async function addRoom(e) {
  e.preventDefault();
  const hotelId = document.getElementById('addRoomHotel').value;
  const type = document.getElementById('addRoomType').value.trim();
  const price = parseFloat(document.getElementById('addRoomPrice').value);
  const capacity = parseInt(document.getElementById('addRoomCap').value);
  const fd = new FormData();
  fd.append('action', 'addRoom');
  fd.append('hotelId', hotelId);
  fd.append('type', type);
  fd.append('price', price);
  fd.append('capacity', capacity);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) {
      await initData();
      closeModal('hotelModal');
      renderOwnerContent();
      showToast('Room added!');
    } else {
      showToast(data.error || 'Failed to add room', 'error');
    }
  } catch (err) { showToast('Server error', 'error'); }
}

function openAddStaffModal() {
  const myHotels = (DB.get('hotels') || []).filter(h => h.ownerId === currentUser.id);
  const hotelOpts = myHotels.map(h => `<option value="${h.id}">${h.name}</option>`).join('');
  document.getElementById('hotelModalContent').innerHTML = `
    <div class="p-6">
      <div class="flex items-center justify-between mb-5">
        <h2 class="text-xl font-black text-gray-900">Add Staff Member</h2>
        <button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button>
      </div>
      <div id="addStaffError" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
      <form onsubmit="addStaff(event)" class="space-y-4">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="block text-sm font-bold text-gray-700 mb-1">First Name *</label><input id="staffFirst" type="text" required placeholder="Jane" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-sm font-bold text-gray-700 mb-1">Last Name *</label><input id="staffLast" type="text" required placeholder="Doe" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
        </div>
        <div><label class="block text-sm font-bold text-gray-700 mb-1">Email *</label><input id="staffEmail" type="email" required placeholder="jane@hotel.com" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-sm font-bold text-gray-700 mb-1">Phone</label><input id="staffPhone" type="tel" placeholder="+1 234 567 890" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
        <div><label class="block text-sm font-bold text-gray-700 mb-1">Assign to Hotel *</label><select id="staffHotel" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm">${hotelOpts}</select></div>
        <div><label class="block text-sm font-bold text-gray-700 mb-1">Temporary Password *</label><input id="staffPassword" type="text" required placeholder="staff123" minlength="6" class="w-full px-3 py-2.5 border border-gray-300 rounded text-sm"/></div>
        <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">Add Staff Member</button>
      </form>
    </div>`;
  openModal('hotelModal');
}

async function addStaff(e) {
  e.preventDefault();
  const first = document.getElementById('staffFirst').value.trim();
  const last = document.getElementById('staffLast').value.trim();
  const email = document.getElementById('staffEmail').value.trim().toLowerCase();
  const phone = document.getElementById('staffPhone').value.trim();
  const hotelId = document.getElementById('staffHotel').value;
  const password = document.getElementById('staffPassword').value;
  const errEl = document.getElementById('addStaffError');
  const fd = new FormData();
  fd.append('action', 'signup_staff');
  fd.append('fname', first);
  fd.append('lname', last);
  fd.append('email', email);
  fd.append('phone', phone);
  fd.append('password', password);
  fd.append('confirm_password', password);
  fd.append('hotelId', hotelId);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) {
      await initData();
      closeModal('hotelModal');
      renderOwnerContent();
      showToast('Staff member added!');
    } else {
      errEl.textContent = data.error || 'Failed to add staff';
      errEl.classList.remove('hidden');
    }
  } catch (err) { errEl.textContent = 'Server error occurred.'; errEl.classList.remove('hidden'); }
}

// ========== OWNER HOTEL CRUD ==========
function ownerEditHotel(id) {
  const h = (DB.get('hotels') || []).find(h => h.id === id);
  if (!h) return;
  document.getElementById('hotelModalContent').innerHTML = `
    <div class="p-6">
      <div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">Edit Hotel</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>
      <div id="ownerHotelErr" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
      <form onsubmit="ownerSaveHotel(event,'${id}')" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Hotel Name *</label><input id="ohName" required value="${h.name}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">City *</label><input id="ohCity" required value="${h.city}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Country *</label><input id="ohCountry" required value="${h.location.split(', ').pop() || 'Philippines'}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Stars</label><select id="ohStars" class="w-full px-3 py-2 border border-gray-300 rounded text-sm">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${h.stars === n ? 'selected' : ''}>${n} Star${n > 1 ? 's' : ''}</option>`).join('')}</select></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Type</label><select id="ohType" class="w-full px-3 py-2 border border-gray-300 rounded text-sm">${['Hotel', 'Resort', 'Inn', 'Lodge', 'Boutique', 'Hostel'].map(t => `<option ${h.category === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Description</label><textarea id="ohDesc" rows="2" class="w-full px-3 py-2 border border-gray-300 rounded text-sm resize-none">${h.description || ''}</textarea></div>
          <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Amenities (comma separated)</label><input id="ohAmenities" value="${(h.amenities || []).join(', ')}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Photo <span class="text-gray-400 font-normal">(optional — leave blank to keep current)</span></label><input id="ohImg" type="file" accept="image/*" class="w-full text-sm text-gray-500 border border-gray-300 rounded px-3 py-1.5"/></div>
        </div>
        <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">Save Changes</button>
      </form>
    </div>`;
  openModal('hotelModal');
}

async function ownerSaveHotel(e, id) {
  e.preventDefault();
  const errEl = document.getElementById('ownerHotelErr');
  const fd = new FormData();
  fd.append('action', 'updateHotel'); fd.append('id', id);
  fd.append('name', document.getElementById('ohName').value.trim());
  fd.append('city', document.getElementById('ohCity').value.trim());
  fd.append('country', document.getElementById('ohCountry').value.trim());
  fd.append('description', document.getElementById('ohDesc').value.trim());
  fd.append('stars', document.getElementById('ohStars').value);
  fd.append('type', document.getElementById('ohType').value);
  fd.append('amenities', document.getElementById('ohAmenities').value);
  const imgFile = document.getElementById('ohImg').files[0];
  if (imgFile) fd.append('hotelImage', imgFile);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) { await initData(); closeModal('hotelModal'); renderOwnerContent(); showToast('Hotel updated!'); }
    else { errEl.textContent = data.error || 'Failed'; errEl.classList.remove('hidden'); }
  } catch (err) { errEl.textContent = 'Server error'; errEl.classList.remove('hidden'); }
}

function ownerDeleteHotel(id) {
  const h = (DB.get('hotels') || []).find(h => h.id === id);
  if (!h) return;
  showConfirm('Delete Hotel', `Permanently delete "${h.name}"? All rooms and bookings will also be removed.`, () => {
    const fd = new FormData(); fd.append('action', 'deleteHotel'); fd.append('id', id);
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderOwnerContent(); renderFeaturedHotels(); showToast('Hotel deleted'); }); }
      else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}

// ========== OWNER ROOM CRUD ==========
function ownerEditRoom(id) {
  const r = (DB.get('rooms') || []).find(r => r.id === id);
  if (!r) return;
  document.getElementById('hotelModalContent').innerHTML = `
    <div class="p-6">
      <div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">Edit Room</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>
      <div id="ownerRoomErr" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
      <form onsubmit="ownerSaveRoom(event,'${id}')" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Room Type *</label><input id="orType" required value="${r.type}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Price/Night *</label><input id="orPrice" type="number" required min="1" value="${r.price}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Capacity</label><select id="orCap" class="w-full px-3 py-2 border border-gray-300 rounded text-sm">${[1, 2, 3, 4, 6, 8].map(n => `<option value="${n}" ${r.capacity === n ? 'selected' : ''}>${n} Guest${n > 1 ? 's' : ''}</option>`).join('')}</select></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Status</label><select id="orStatus" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"><option value="available" ${r.available ? 'selected' : ''}>Available</option><option value="occupied" ${!r.available ? 'selected' : ''}>Occupied</option></select></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Size</label><input id="orSize" value="${r.size || ''}" placeholder="35 sqm" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Bed Type</label><input id="orBeds" value="${r.beds || ''}" placeholder="1 King Bed" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
        </div>
        <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">Save Changes</button>
      </form>
    </div>`;
  openModal('hotelModal');
}

async function ownerSaveRoom(e, id) {
  e.preventDefault();
  const errEl = document.getElementById('ownerRoomErr');
  const fd = new FormData();
  fd.append('action', 'updateRoom'); fd.append('id', id);
  fd.append('type', document.getElementById('orType').value.trim());
  fd.append('price', document.getElementById('orPrice').value);
  fd.append('capacity', document.getElementById('orCap').value);
  fd.append('status', document.getElementById('orStatus').value);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) { await initData(); closeModal('hotelModal'); renderOwnerContent(); showToast('Room updated!'); }
    else { errEl.textContent = data.error || 'Failed'; errEl.classList.remove('hidden'); }
  } catch (err) { errEl.textContent = 'Server error'; errEl.classList.remove('hidden'); }
}

function ownerDeleteRoom(id) {
  showConfirm('Delete Room', 'Permanently delete this room?', () => {
    const fd = new FormData(); fd.append('action', 'deleteRoom'); fd.append('id', id);
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderOwnerContent(); showToast('Room deleted'); }); }
      else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}

// ========== OWNER STAFF CRUD ==========
function ownerEditStaff(id) {
  const s = (DB.get('users') || []).find(u => u.id === id);
  const myHotels = (DB.get('hotels') || []).filter(h => h.ownerId === currentUser.id);
  if (!s) return;
  const hotelOpts = myHotels.map(h => `<option value="${h.id}" ${s.hotelId === h.id ? 'selected' : ''}>${h.name}</option>`).join('');
  document.getElementById('hotelModalContent').innerHTML = `
    <div class="p-6">
      <div class="flex items-center justify-between mb-4"><h2 class="text-xl font-black text-gray-900">Edit Staff Member</h2><button onclick="closeModal('hotelModal')" class="w-8 h-8 rounded-full hover:bg-gray-100 flex items-center justify-center text-gray-400 text-lg">&#x2715;</button></div>
      <div id="ownerStaffErr" class="hidden bg-red-50 border border-red-200 text-red-700 text-sm rounded px-4 py-3 mb-4"></div>
      <form onsubmit="ownerSaveStaff(event,'${id}')" class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div><label class="block text-xs font-bold text-gray-700 mb-1">First Name *</label><input id="osFirst" required value="${s.firstName}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Last Name *</label><input id="osLast" required value="${s.lastName}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div class="col-span-2"><label class="block text-xs font-bold text-gray-700 mb-1">Email *</label><input id="osEmail" type="email" required value="${s.email}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Phone</label><input id="osPhone" value="${s.phone || ''}" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"/></div>
          <div><label class="block text-xs font-bold text-gray-700 mb-1">Assign to Hotel</label><select id="osHotel" class="w-full px-3 py-2 border border-gray-300 rounded text-sm"><option value="">— None —</option>${hotelOpts}</select></div>
        </div>
        <button type="submit" class="btn-bk w-full py-2.5 rounded text-sm font-bold">Save Changes</button>
      </form>
    </div>`;
  openModal('hotelModal');
}

async function ownerSaveStaff(e, id) {
  e.preventDefault();
  const errEl = document.getElementById('ownerStaffErr');
  const fd = new FormData();
  fd.append('action', 'updateStaff'); fd.append('id', id);
  fd.append('fname', document.getElementById('osFirst').value.trim());
  fd.append('lname', document.getElementById('osLast').value.trim());
  fd.append('email', document.getElementById('osEmail').value.trim());
  fd.append('phone', document.getElementById('osPhone').value.trim() || '09000000000');
  fd.append('hotelId', document.getElementById('osHotel').value);
  try {
    const res = await fetch('/api', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) { await initData(); closeModal('hotelModal'); renderOwnerContent(); showToast('Staff updated!'); }
    else { errEl.textContent = data.error || 'Failed'; errEl.classList.remove('hidden'); }
  } catch (err) { errEl.textContent = 'Server error'; errEl.classList.remove('hidden'); }
}

function ownerDeleteStaff(id) {
  showConfirm('Remove Staff', 'Remove this staff member?', () => {
    const fd = new FormData(); fd.append('action', 'deleteUser'); fd.append('id', id); fd.append('type', 'staff');
    fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
      if (d.success) { initData().then(() => { renderOwnerContent(); showToast('Staff removed'); }); }
      else { showToast(d.error || 'Failed', 'error'); }
    });
  });
}

function assignStaffToHotel(staffId, hotelId) {
  const users = DB.get('users') || [], s = users.find(u => u.id === staffId);
  if (!s) return;

  const fd = new FormData();
  fd.append('action', 'updateStaff');
  fd.append('id', staffId);
  fd.append('fname', s.firstName);
  fd.append('lname', s.lastName);
  fd.append('email', s.email);
  fd.append('phone', s.phone || '09000000000');
  fd.append('hotelId', hotelId);

  fetch('/api', { method: 'POST', body: fd })
    .then(r => r.json())
    .then(data => {
      if (data.success) {
        initData().then(() => {
          renderOwnerContent();
          showToast('Staff hotel updated!');
        });
      } else {
        showToast(data.error || 'Failed to assign staff', 'error');
      }
    })
    .catch(() => showToast('Network error', 'error'));
}

function updateBookingStatus(bookingId, status) {
  const fd = new FormData();
  fd.append('action', 'updateBookingStatus');
  fd.append('id', bookingId);
  fd.append('status', status);
  fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
    if (d.success) { initData().then(() => { renderOwnerContent(); showToast('Status updated!'); }); } else { showToast(d.error || 'Failed', 'error'); }
  });
}

// ========== STAFF ==========
let currentStaffTab = 'assigned';
let staffBookingFilter = 'all';

function staffTab(tab) {
  currentStaffTab = tab;
  staffBookingFilter = 'all';
  document.querySelectorAll('#staffView .sidebar-link').forEach(b => b.classList.remove('active'));
  const links = document.querySelectorAll('#staffView .sidebar-link');
  const idx = ['assigned', 'rooms'].indexOf(tab);
  if (links[idx]) links[idx].classList.add('active');
  renderStaffContent();
}

function setStaffBookingFilter(filter) {
  staffBookingFilter = filter;
  renderStaffContent();
}

function renderStaffContent() {
  if (!currentUser) return;
  const el = document.getElementById('staffContent');
  const allBookings = DB.get('bookings') || [], allHotels = DB.get('hotels') || [], allRooms = DB.get('rooms') || [], allUsers = DB.get('users') || [];
  const myBookings = allBookings.filter(b => b.hotelId === currentUser.hotelId);
  const myRooms = allRooms.filter(r => (r.assignedStaff || []).includes(currentUser.id));
  const myHotel = allHotels.find(h => h.id === currentUser.hotelId) || null;

  if (currentStaffTab === 'assigned') {
    const filterTabs = `
      <div class="flex gap-2 overflow-x-auto scrollbar-hide mb-6 border-b border-gray-200 pb-3">
        <button onclick="setStaffBookingFilter('all')" class="flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${staffBookingFilter === 'all' ? 'bg-bk-navy text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}">All</button>
        <button onclick="setStaffBookingFilter('pending')" class="flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${staffBookingFilter === 'pending' ? 'bg-yellow-500 text-white' : 'bg-yellow-50 text-yellow-700 hover:bg-yellow-100'}">Pending</button>
        <button onclick="setStaffBookingFilter('confirmed')" class="flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${staffBookingFilter === 'confirmed' ? 'bg-blue-500 text-white' : 'bg-blue-50 text-blue-700 hover:bg-blue-100'}">Confirmed</button>
        <button onclick="setStaffBookingFilter('completed')" class="flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${staffBookingFilter === 'completed' ? 'bg-green-500 text-white' : 'bg-green-50 text-green-700 hover:bg-green-100'}">Completed</button>
        <button onclick="setStaffBookingFilter('cancelled')" class="flex-shrink-0 px-4 py-1.5 rounded-full text-sm font-semibold transition-colors ${staffBookingFilter === 'cancelled' ? 'bg-red-500 text-white' : 'bg-red-50 text-red-700 hover:bg-red-100'}">Cancelled</button>
      </div>
    `;

    const statuses = staffBookingFilter === 'all' ? ['pending', 'confirmed', 'completed', 'cancelled'] : [staffBookingFilter];
    let groupedBookings = statuses.map(status => {
      const bks = myBookings.filter(b => b.status === status);
      if (!bks.length) return '';
      
      const title = status.charAt(0).toUpperCase() + status.slice(1) + ' Bookings';
      const badgeColor = status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                         status === 'confirmed' ? 'bg-blue-100 text-blue-800' :
                         status === 'completed' ? 'bg-green-100 text-green-800' :
                         'bg-red-100 text-red-800';

      return `
        <div class="mb-8 animate-fade">
          ${staffBookingFilter === 'all' ? `
          <div class="flex items-center gap-2 mb-4 border-b border-gray-100 pb-2">
            <h3 class="font-bold text-lg text-gray-800">${title}</h3>
            <span class="text-xs font-bold px-2 py-0.5 rounded-full ${badgeColor}">${bks.length}</span>
          </div>` : ''}
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${bks.map(b => {
              const h = allHotels.find(x => x.id === b.hotelId) || {}; const u = allUsers.find(x => x.id === b.userId) || {}; const r = allRooms.find(x => x.id === b.roomId) || {}; const nights = nightsBetween(b.checkIn, b.checkOut); return `
              <div class="bg-white rounded-lg border border-gray-200 p-5 shadow-sm hover:shadow transition-shadow flex flex-col">
                <div class="flex items-start justify-between mb-3">
                  <div><h3 class="font-bold text-gray-900">${h.name || '—'}</h3><p class="text-xs text-gray-400">${r.type || '—'} · ${r.size || ''}</p></div>
                  <span class="text-[10px] font-bold px-2 py-1 rounded-full ${badgeClass(b.status)} uppercase tracking-wider">${b.status}</span>
                </div>
                <div class="grid grid-cols-2 gap-y-2 gap-x-3 text-sm mb-4">
                  <div><p class="text-gray-400 text-[10px] uppercase">Guest</p><p class="font-semibold text-gray-700 text-xs">${u.firstName || ''} ${u.lastName || ''}</p></div>
                  <div><p class="text-gray-400 text-[10px] uppercase">Guests</p><p class="font-semibold text-gray-700 text-xs">${b.guests}</p></div>
                  <div><p class="text-gray-400 text-[10px] uppercase">Check-in</p><p class="font-semibold text-gray-700 text-xs">${formatDate(b.checkIn)}</p></div>
                  <div><p class="text-gray-400 text-[10px] uppercase">Check-out</p><p class="font-semibold text-gray-700 text-xs">${formatDate(b.checkOut)}</p></div>
                </div>
                <div class="flex-1">
                  ${b.actualCheckIn || b.actualCheckOut ? `<div class="bg-gray-50 border border-gray-200 rounded px-3 py-2 text-xs mb-3 space-y-1">
                    ${b.actualCheckIn ? `<div class="text-green-700 font-medium">In: ${new Date(b.actualCheckIn).toLocaleString()}</div>` : ''}
                    ${b.actualCheckOut ? `<div class="text-blue-700 font-medium">Out: ${new Date(b.actualCheckOut).toLocaleString()}</div>` : ''}
                  </div>` : ''}
                  ${b.specialReq ? `<div class="bg-yellow-50 border border-yellow-200 rounded px-3 py-2 text-xs text-yellow-800 mb-3"><i class="fa-solid fa-note-sticky mr-1"></i>${b.specialReq}</div>` : ''}
                </div>
                <div class="flex items-center justify-between border-t border-gray-100 pt-3 mt-auto">
                  <span class="font-black text-gray-900">$${b.total} · <span class="text-xs font-normal text-gray-500">${nights} night${nights > 1 ? 's' : ''}</span></span>
                  <div class="flex gap-2">
                    <select class="text-xs border border-gray-200 rounded px-2 py-1.5 text-gray-700 focus:outline-none focus:border-bk-blue" onchange="staffUpdateBooking('${b.id}',this.value)">
                      <option value="pending" ${b.status === 'pending' ? 'selected' : ''}>Pending</option>
                      <option value="confirmed" ${b.status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
                      <option value="completed" ${b.status === 'completed' ? 'selected' : ''}>Completed</option>
                      <option value="cancelled" ${b.status === 'cancelled' ? 'selected' : ''}>Cancelled</option>
                    </select>
                  </div>
                </div>
              </div>`;
            }).join('')}
          </div>
        </div>`;
    }).join('');

    if (!groupedBookings.trim()) {
      groupedBookings = `<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center animate-fade"><h3 class="text-lg font-bold text-gray-500 mb-2">No bookings found</h3><p class="text-gray-400 text-sm">There are no ${staffBookingFilter !== 'all' ? staffBookingFilter : ''} bookings at the moment.</p></div>`;
    }

    el.innerHTML = `<div class="animate-fade">
      <div class="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 class="text-2xl font-black text-gray-900 mb-0.5">Hotel Bookings</h2>
          ${myHotel ? `<p class="text-gray-400 text-sm">Working at: <span class="font-bold text-bk-blue">${myHotel.name}</span></p>` : '<p class="text-gray-400 text-sm">Not assigned to any hotel</p>'}
        </div>
      </div>
      ${myBookings.length ? filterTabs : ''}
      ${myBookings.length ? groupedBookings : `<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center"><h3 class="text-lg font-bold text-gray-500 mb-2">No hotel bookings</h3><p class="text-gray-400 text-sm">No bookings found for your hotel</p></div>`}
    </div>`;
  }
  else if (currentStaffTab === 'rooms') {
    el.innerHTML = `<div class="animate-fade">
      <h2 class="text-2xl font-black text-gray-900 mb-5">My Assigned Rooms</h2>
      ${myRooms.length ? `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        ${myRooms.map(r => {
      const h = allHotels.find(h => h.id === r.hotelId) || {}; const ab = allBookings.filter(b => b.roomId === r.id && ['confirmed', 'pending'].includes(b.status)); return `
          <div class="bg-white rounded-lg border border-gray-200 p-4">
            <div class="flex items-start justify-between mb-2">
              <div><h3 class="font-bold text-gray-900">${r.type}</h3><p class="text-xs text-gray-400">${h.name || '—'}</p></div>
              <span class="text-xs font-bold px-2 py-1 rounded-full ${r.available ? 'badge-approved' : 'badge-rejected'}">${r.available ? 'Available' : 'Occupied'}</span>
            </div>
            <div class="space-y-1 text-sm text-gray-600 mb-3">
              <div class="flex items-center gap-2 text-xs"><i class="fa-solid fa-ruler w-4 text-gray-400"></i>${r.size || 'N/A'}</div>
              <div class="flex items-center gap-2 text-xs"><i class="fa-solid fa-bed w-4 text-gray-400"></i>${r.beds || 'N/A'}</div>
              <div class="flex items-center gap-2 text-xs"><i class="fa-solid fa-person w-4 text-gray-400"></i>Up to ${r.capacity} guests</div>
              <div class="flex items-center gap-2 text-xs"><i class="fa-solid fa-dollar-sign w-4 text-gray-400"></i>$${r.price}/night</div>
            </div>
            ${ab.length ? `<div class="bg-blue-50 border border-blue-100 rounded px-3 py-1.5 text-xs text-bk-blue font-semibold"><i class="fa-solid fa-calendar-check mr-1"></i>${ab.length} active booking${ab.length > 1 ? 's' : ''}</div>` : ''}
          </div>`;
    }).join('')}
      </div>`: `<div class="bg-white rounded-lg border border-dashed border-gray-200 p-16 text-center"><h3 class="text-lg font-bold text-gray-500 mb-2">No rooms assigned</h3><p class="text-gray-400 text-sm">Your hotel owner will assign rooms to you</p></div>`}
    </div>`;
  }
}

function staffUpdateBooking(bookingId, status) {
  const fd = new FormData();
  fd.append('action', 'updateBookingStatus');
  fd.append('id', bookingId);
  fd.append('status', status);
  fetch('/api', { method: 'POST', body: fd }).then(r => r.json()).then(d => {
    if (d.success) { initData().then(() => { renderStaffContent(); showToast('Booking updated to ' + status + '!'); }); } else { showToast(d.error || 'Failed', 'error'); }
  });
}

window.onload = function () { var d = document.createElement("div"); d.id = "appLoadFinished"; document.body.appendChild(d); };
