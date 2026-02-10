const path = require("path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const bodyParser = require("body-parser");

const { flashMiddleware } = require("./middlewares/flash");
const posRoutes = require("./routes/pos.routes");
const adminRoutes = require("./routes/admin.routes");

const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan("dev"));
app.use(cookieParser());
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());

app.use(
  session({
    secret: process.env.SESSION_SECRET || "cambia-esto",
    resave: false,
    saveUninitialized: true,
    cookie: { maxAge: 1000 * 60 * 60 * 12 }
  })
);

app.use(flashMiddleware);
app.use(express.static(path.join(__dirname, "public")));

app.use((req, res, next) => {
  if (!req.session.cart) req.session.cart = {};
  next();
});

app.use("/", posRoutes);
app.use("/admin", adminRoutes);

app.use((req, res) => res.status(404).send("404 - No encontrado"));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`POS corriendo en http://localhost:${port}`));
