const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: 'postgres',
  host: 'localhost',
  database: 'lavanda_cake',
  password: 'Passw0rd',
  port: 5432,
});

module.exports = {
  query: (text, params) => pool.query(text, params),
};