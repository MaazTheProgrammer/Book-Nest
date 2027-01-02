import express from "express";
import { Pool } from "@neondatabase/serverless";
import dotenv from "dotenv";
import axios from "axios";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import session from "express-session";
import pgSession from "connect-pg-simple";
import { csrfSync } from "csrf-sync";
import helmet, { contentSecurityPolicy } from "helmet";
import { rateLimit } from "express-rate-limit";
import {body, validationResult} from "express-validator";

const app = express();
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: "Too many requests. Please try again later."
});
app.use(
    helmet({
        contentSecurityPolicy: {
            directives: {
                imgSrc: [
                    "'self'",
                    "data:",
                    "https://covers.openlibrary.org",
                    "https://archive.org",
                    "https://*.us.archive.org"
                ]
            }
        }
    })
);
const PORT = process.env.PORT || 3000;
dotenv.config();

const db = new Pool({
    connectionString: process.env.DATABASE_URL
});

db.on("error", (err) => {
    console.error("Unexpected main database connection error ", err);
});

app.set("trust proxy", 1);



const sessionPool = new Pool({
    connectionString: process.env.DATABASE_URL
});

sessionPool.on("error", (err) => {
    console.error("Unexpected session database session error", err);
});

const PgSession = pgSession(session);

app.use(session({
    store: new PgSession({
        pool: sessionPool,
        createTableIfMissing: true
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24
    }
}));

app.use(passport.initialize());
app.use(passport.session());
app.use(express.urlencoded({ extended: true }));

const { generateToken, csrfSynchronisedProtection } = csrfSync({
    getTokenFromRequest: (req) => req.body?._csrf
});

app.use(csrfSynchronisedProtection);

app.use((req, res, next) => {
    res.locals.currentUser = req.user;
    res.locals.csrfToken = generateToken(req);
    next();
});

app.use(express.static('public'));

function ensureAuthenticated(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }

    res.redirect("/login");
}


async function userBooks(userId) {
    try {
        const result = await db.query("SELECT * FROM books WHERE userid = $1 ORDER BY id ASC", [userId]);
        return result.rows;
    } catch (err) {
        console.log(err);
    }
};

async function statistics(userId) {
    try {
        const total = await db.query("SELECT COUNT(*) FROM books WHERE userid = $1", [userId]);
        const totalReads = await db.query("SELECT COUNT(*) FILTER (WHERE status = 'Read') FROM books WHERE userid = $1", [userId]);
        const avgRating = await db.query("SELECT ROUND(AVG(rating), 1)FROM books WHERE userid = $1", [userId]);

        return {total: total.rows[0].count , totalReads: totalReads.rows[0].count, avgRating: avgRating.rows[0].round ?? 0};
    } catch (err) {
        console.log(err);
    }
};
function shuffleBooks(books) {
    const shuffled = [...books];

    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    return shuffled;
}

const validateBook = [
    body("title")
        .trim()
        .notEmpty()
        .withMessage("Book Title is required")
        .isLength({ max:200 })
        .withMessage("Book title must not exceed 200 characters."),

    body("author")
        .trim()
        .notEmpty()
        .withMessage("Author name is required.")
        .isLength({ max: 150 })
        .withMessage("Author name must not exceed 150 characters"),

    body("rating")
        .isInt({ min: 1, max: 5 })
        .withMessage("Rating must be between 1 and 5"),

    body("status")
        .isIn(["Read", "Reading", "Want to Read"])
        .withMessage("Please select a proper reading status"),

    body("review")
        .optional({ values: "falsy" })
        .trim()
        .isLength({ max: 2000 })
        .withMessage("Review must not exceed 2000 characters.")
];

const editValidateBook = [
    body("rating")
        .isInt({ min: 1, max: 5 })
        .withMessage("Rating must be between 1 and 5"),

    body("status")
        .isIn(["Read", "Reading", "Want to Read"])
        .withMessage("Please select a proper reading status"),

    body("review")
        .optional({ values: "falsy" })
        .trim()
        .isLength({ max: 2000 })
        .withMessage("Review must not exceed 2000 characters.")
];

app.get("/", ensureAuthenticated, async(req, res) => {

    try {
        const {total, totalReads, avgRating} = await statistics(req.user.id);
        const books = await userBooks(req.user.id);
        const userSearch = req.query.search;
        const search = req.query.search || "";
        if(userSearch){
            const searchResult = await db.query(`
                SELECT *
                FROM books 
                WHERE userid = $2 AND (title ILIKE $1 OR author ILIKE $1)
                ;`,[`%${userSearch}%`, req.user.id]);
            res.render("index.ejs", {
                books : searchResult.rows,
                search: search,
                total: total,
                completed: totalReads,
                avgRating: avgRating
            });
        }else{
            res.render("index.ejs", {
                books: books,
                search: search,
                total: total,
                completed: totalReads,
                avgRating: avgRating,
                message: req.query.message
            });
        } 

    } catch (err) {
        console.log(err);
    }


});

app.get("/login", (req, res) => {
    res.render("login.ejs");
});

app.get(
    "/auth/google",
    authLimiter,
    passport.authenticate("google", {
        scope: ["profile", "email"]
    })
);

app.get(
    "/auth/google/callback",
    passport.authenticate("google", {
        failureRedirect: "/login"
    }),
    (req, res) => {
        res.redirect("/");
    }
);

app.post("/logout", ensureAuthenticated, (req, res, next) => {
    req.logout((err) => {
        if(err){
            return next(err);
        }

        req.session.destroy((err) => {
            if(err){
                return next(err);
            }
            res.clearCookie("connect.sid");
            res.redirect("/login");
        });
    });
});





app.post('/books',
    ensureAuthenticated, 
    validateBook, 
    async (req, res) => {

    const errors = validationResult(req);

    if(!errors.isEmpty()){
        const userBooksList = await userBooks(req.user.id);
        const {total, totalReads, avgRating} = await statistics(req.user.id);

        return res.status(400).render("index.ejs", {
            books: userBooksList,
            total: total,
            completed: totalReads,
            avgRating: avgRating,
            search: "",
            errors: errors.array()
        });
    }

    try {
        const { title, author, isbn, rating, status, review, coverurl } = req.body;
        await db.query(`
            INSERT INTO books(title, author, isbn, rating, status, review, coverurl, userid)
            VALUES($1, $2, $3, $4, $5, $6, $7, $8)
            `,
            [title, author, isbn, rating, status, review, isbn ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-M.jpg` : null, req.user.id]
        );
        res.redirect('/');
    } catch (err) {
        if (err.code === "23505") {
            return res.redirect("/?message=duplicate");
        }
        console.log(err);
        res.status(500).send("Book Already Exists in your Collection!");
    }
    
});

app.post("/books/:id/edit", 
    ensureAuthenticated,
    editValidateBook, 
    async (req, res) => {

    const errors = validationResult(req);

    if(!errors.isEmpty()){
        const userBooksList = await userBooks(req.user.id);
        const {total, totalReads, avgRating} = await statistics(req.user.id);

        return res.status(400).render("index.ejs", {
            books: userBooksList,
            total: total,
            completed: totalReads,
            avgRating: avgRating,
            search: "",
            errors: errors.array()
        });
    }

    try {
        const id = req.params.id;
        const {rating, status, review} = req.body;
        await db.query(`
            UPDATE books
            SET 
            rating = $1,
            status = $2,
            review = $3
            WHERE userid = $4
            AND id = $5;
            `,
            [rating, status, review, req.user.id, id]);
        res.redirect("/");
    } catch (err) {
        console.log(err);
    }
});

app.post("/books/:id/delete", ensureAuthenticated, async (req, res) => {
    try {
        const id = req.params.id;
        await db.query(`DELETE FROM books WHERE userid = $1 AND id = $2`, [req.user.id, id]);
        console.log(`The book with id: ${id} has been deleted`);
        res.redirect("/");
    } catch (err) {
        console.log(err);
    }
});

app.get("/discover", async (req, res) => {
    try {
        const search = req.query.search || "";

        let books = [];

        if (search) {
            // We'll fetch books from Open Library here.
            const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(search)}&fields=title,author_name,first_publish_year,isbn,cover_i&limit=12`;
            const response = await axios.get(url);
            books = response.data.docs;
        }else{
            const authors = [
                "Morgan",
                "Charles Dickens",
                "Agatha Christie",
                "Antoine de Saint-Exupéry"
            ];

            const responses = await Promise.all(
                authors.map(author => {
                const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(author)}&fields=title,author_name,first_publish_year,isbn,cover_i&limit=10`;

                return axios.get(url);
                })
            );

            responses.forEach(response => {
                const randomBooks = shuffleBooks(response.data.docs).slice(0, 3);
                books.push(...randomBooks);
            });

            books = shuffleBooks(books);
        }
        res.render("discover.ejs", {
            books: books,
            search: search,
            message: req.query.message,
            });

    } catch (err) {
        console.log(err);
        res.status(500).send("Something went wrong while searching for books.");
    }
});

app.post("/discover/add", ensureAuthenticated, async (req, res) => {
    try {
        const {title, author, isbn, cover_i} = req.body;
        const coverurl = cover_i
            ? `https://covers.openlibrary.org/b/id/${encodeURIComponent(cover_i)}-M.jpg`
            : isbn
                ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-M.jpg`
                : null;
        await db.query(`
                INSERT INTO books(title, author, isbn, status, coverurl, userid)
                VALUES($1, $2, $3, 'Want to Read', $4, $5)
                `,
                [title, author, isbn, coverurl, req.user.id]
            );
        res.redirect("/?message=added");
    } catch (err) {
        if (err.code === "23505") {
            return res.redirect("/discover/?message=duplicate");
        }
        console.error(err);
        res.status(500).send("Something went wrong while adding the book.");
    }
    
});

passport.use(
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackURL: process.env.GOOGLE_CALLBACK_URL
        },
        async(accessToken, refreshToken, profile, cb) => {
            try {
                const googleId = profile.id;
                const username = profile.displayName;
                const email = profile.emails?.[0]?.value || null;

                const result = await db.query(
                   `INSERT INTO users (email, username, login_method, googleid)
                    VALUES ($1, $2, $3, $4)
                    ON CONFLICT (googleid)
                    DO UPDATE SET
                        username = EXCLUDED.username,
                        email = EXCLUDED.email
                    RETURNING id, username, email, googleid`,
                    [email, username, "Google", googleId]
                );
                return cb(null, result.rows[0]);
            } catch (err) {
                return cb(err, null);
            }
        }
    )
);

passport.serializeUser((user, cb) => {
    cb(null, user.id);
});

passport.deserializeUser(async (id, cb) =>{
    try {
            const result = await db.query(
                "SELECT id ,username, email FROM users WHERE id = $1",
            [id]
        );

        if(result.rows.length === 0){
            return cb(null, false);
        }

        cb(null, result.rows[0]);
        
    } catch (err) {
        cb(err, null);
    }
});


app.use((err, req, res, next) => {
    if (err.code === "EBADCSRFTOKEN") {
        return res.status(403).render("403.ejs");
    }

    next(err);
});

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});