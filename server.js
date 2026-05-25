const express = require('express');
const session = require('express-session');
const multer = require('multer');
const path = require('path');
const os = require('os');
const apiRouter = require('./backend/routes/api');

const app = express();
const upload = multer({ dest: os.tmpdir() });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: 'stayease-secret-key-123',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false } // Set to true if using HTTPS
}));

// Serve static frontend files
app.use('/', express.static(path.join(__dirname, '/')));
// Alias for legacy image paths
app.use('/booking.com', express.static(path.join(__dirname, '/')));

// Favicon fix to prevent 404s
app.get('/favicon.ico', (req, res) => res.status(204).end());

// Mount central API router
app.all('/api', upload.any(), apiRouter);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
