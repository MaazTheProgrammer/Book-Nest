import express from "express";
import bodyParser from "body-parser";
import pg from "pg";
import dotenv from "dotenv";

const app = express();
const port = 3000;
dotenv.config();

const db = new pg.Client({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});

db.connect();

app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));


let books = [];

async function userBooks() {
    try {
        const result = await db.query("SELECT * FROM books ORDER BY id ASC");
        return result.rows;
    } catch (err) {
        console.log(err);
    }
};

async function statistics() {
    try {
        const total = await db.query("SELECT COUNT(*) FROM books");
        const totalReads = await db.query("SELECT COUNT(*) FILTER (WHERE status = 'Read') FROM books;");
        const avgRating = await db.query("SELECT ROUND(AVG(rating), 1)FROM books;");

        return {total: total.rows[0].count , totalReads: totalReads.rows[0].count, avgRating: avgRating.rows[0].round};
    } catch (err) {
        console.log(err);
    }
};



app.get("/", async(req, res) => {

    try {
        const {total, totalReads, avgRating} = await statistics();
        const books = await userBooks();
        console.log(req.query.search);
        const userSearch = req.query.search;
        const search = req.query.search || "";
        if(userSearch){
            const searchResult = await db.query(`
                SELECT *
                FROM books 
                WHERE title ILIKE $1 OR author ILIKE $1
                ;`,[`%${userSearch}%`]);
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
                avgRating: avgRating
            });
        } 

    } catch (err) {
        console.log(err);
    }


});



app.post('/books', async (req, res) => {
    try {
        const { title, author, isbn, rating, status, review, coverurl } = req.body;
        await db.query(`
            INSERT INTO books(title, author, isbn, rating, status, review, coverurl)
            VALUES($1, $2, $3, $4, $5, $6, $7)
            `,
            [title, author, isbn, rating, status, review, isbn ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-M.jpg` : null]
        );
        res.redirect('/');
    } catch (err) {
        console.log(err);
    }
    
});

app.post("/books/:id/edit", async (req, res) => {
    try {
        const id = req.params.id;
        const {rating, status, review} = req.body;
        await db.query(`
            UPDATE books
            SET 
            rating = $1,
            status = $2,
            review = $3
            WHERE
            id = $4;
            `,
            [rating, status, review, id]);
        console.log(id, rating, status, review);
        res.redirect("/");
    } catch (err) {
        console.log(err);
    }
});

app.post("/books/:id/delete", async (req, res) => {
    try {
        const id = req.params.id;
        await db.query(`DELETE FROM books WHERE id = $1`, [id]);
        console.log(`The book with id: ${id} has been deleted`);
        res.redirect("/");
    } catch (err) {
        console.log(err);
    }
})


app.listen(port, () => {
    console.log(`Server is running on port ${port}`);
})