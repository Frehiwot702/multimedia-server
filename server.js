const express = require('express');
const oracledb = require('oracledb');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

// Oracle DB configuration
const dbConfig = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  connectString: process.env.DB_CONNECTION_STRING
};

// Search endpoint
app.get('/api/search', async (req, res) => {
  let connection;
  try {
    const { fileType, date, location } = req.query;
    
    connection = await oracledb.getConnection(dbConfig);
    
    let query = `
      SELECT media_id, file_name, media_type, 
             DBMS_LOB.getlength(media_data) AS size_bytes,
             created_date
      FROM media_storev 
      WHERE 1=1
    `;
    
    const binds = [];
    
    // Add file type filter
    if (fileType && fileType !== 'all') {
      query += ` AND media_type = :fileType`;
      binds.push(fileType);
    }
    
    // Add date filter (assuming you have a created_date column)
    if (date) {
      query += ` AND TRUNC(created_date) = TO_DATE(:date, 'DD/MM/YYYY')`;
      binds.push(date);
    }
    
    // Add location filter (you'll need to modify your table structure)
    if (location) {
      query += ` AND UPPER(location) LIKE UPPER(:location)`;
      binds.push(`%${location}%`);
    }
    
    query += ` ORDER BY media_id`;
    
    const result = await connection.execute(query, binds);
    
    res.json({
      success: true,
      data: result.rows.map(row => ({
        media_id: row[0],
        file_name: row[1],
        media_type: row[2],
        size_bytes: row[3],
        created_date: row[4]
      }))
    });
    
  } catch (error) {
    console.error('Database error:', error);
    res.status(500).json({ success: false, error: error.message });
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch (err) {
        console.error(err);
      }
    }
  }
});

// Get file by ID (for download/view)
app.get('/api/file/:id', async (req, res) => {
  let connection;
  try {
    const { id } = req.params;
    
    connection = await oracledb.getConnection(dbConfig);
    
    const result = await connection.execute(
      `SELECT file_name, media_data, media_type 
       FROM media_storev 
       WHERE media_id = :id`,
      [id]
    );
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }
    
    const [fileName, mediaData, mediaType] = result.rows[0];
    
    // Set appropriate headers
    if (mediaType === 'IMAGE') {
      res.setHeader('Content-Type', 'image/jpeg');
    } else if (mediaType === 'VIDEO') {
      res.setHeader('Content-Type', 'video/mp4');
    }
    
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    res.send(mediaData);
    
  } catch (error) {
    console.error('Error fetching file:', error);
    res.status(500).json({ error: error.message });
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch (err) {
        console.error(err);
      }
    }
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});