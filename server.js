const express = require('express');
const cors = require('cors');
const oracledb = require('oracledb');

const app = express();
const PORT = 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Oracle Database configuration 
const dbConfig = {
  user: "student",
  password: "123", 
  connectString: "10.147.17.167:1521/ORCLPDB" 
};


// Test database connection
async function testConnection() {
  let connection;
  try {
    connection = await oracledb.getConnection(dbConfig);
    console.log('✅ Successfully connected to Oracle Database');
    return true;
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    return false;
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch (error) {
        console.error('Error closing connection:', error);
      }
    }
  }
}

// Simple API route to get all media files
app.get('/api/media', async (req, res) => {
  let connection;
  
  try {
    // Connect to Oracle database
    connection = await oracledb.getConnection(dbConfig);
    
    // to check if table exists
    const tableCheckQuery = `
      SELECT COUNT(*) 
      FROM user_tables 
      WHERE table_name = 'MEDIA_STOREV'
    `;
    
    const tableResult = await connection.execute(tableCheckQuery);
    const tableExists = tableResult.rows[0][0] > 0;
    
    if (!tableExists) {
      return res.status(404).json({
        success: false,
        error: 'Table MEDIA_STOREV not found in database'
      });
    }
    
    // Query to get all media files
    const query = `
      SELECT media_id, file_name, media_type, 
             DBMS_LOB.getlength(media_data) AS size_bytes
      FROM media_storev 
      ORDER BY media_id
    `;
  
    const result = await connection.execute(query, [], { outFormat: oracledb.OUT_FORMAT_OBJECT });
 
    const mediaFiles = result.rows.map(row => ({
      media_id: row.MEDIA_ID,
      file_name: row.FILE_NAME,
      media_type: row.MEDIA_TYPE,
      size_bytes: row.SIZE_BYTES
    }));
    
    res.json({
      success: true,
      data: mediaFiles,
      count: mediaFiles.length
    });
    
  } catch (error) {
    console.error('Database error:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch media files',
      message: error.message
    });
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch (error) {
        console.error('Error closing connection:', error);
      }
    }
  }
});

app.get('/api/images/:id', async (req, res) => {
    let connection;
    
    try {
        const mediaId = parseInt(req.params.id);
        
        connection = await oracledb.getConnection(dbConfig);
        
        const query = `
            SELECT file_name, media_type, media_data 
            FROM media_storev 
            WHERE media_id = :id AND media_type = 'IMAGE'
        `;
        
        const result = await connection.execute(query, [mediaId], { outFormat: oracledb.OUT_FORMAT_OBJECT });
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Image not found' });
        }
        
        const file = result.rows[0];
        const fileName = file.FILE_NAME;
        const mediaType = file.MEDIA_TYPE;
        const mediaData = file.MEDIA_DATA;
        
        // Determine content type based on file extension
        let contentType = 'image/jpeg'; // default
        if (fileName.toLowerCase().endsWith('.png')) {
            contentType = 'image/png';
        } else if (fileName.toLowerCase().endsWith('.gif')) {
            contentType = 'image/gif';
        } else if (fileName.toLowerCase().endsWith('.bmp')) {
            contentType = 'image/bmp';
        }
        
        // Set headers and send image data
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=3600'); // Cache for 1 hour
        res.send(mediaData);
        
    } catch (error) {
        console.error('Error fetching image:', error);
        res.status(500).json({ error: 'Failed to fetch image' });
    } finally {
        if (connection) {
            try {
                await connection.close();
            } catch (error) {
                console.error('Error closing connection:', error);
            }
        }
    }
});

// Serve any file (images, videos, etc.)
app.get('/api/files/:id', async (req, res) => {
    let connection;
    
    try {
        const mediaId = parseInt(req.params.id);
        
        connection = await oracledb.getConnection(dbConfig);
        
        const query = `
            SELECT file_name, media_type, media_data 
            FROM media_storev 
            WHERE media_id = :id
        `;
        
        const result = await connection.execute(query, [mediaId], { outFormat: oracledb.OUT_FORMAT_OBJECT });
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'File not found' });
        }
        
        const file = result.rows[0];
        const fileName = file.FILE_NAME;
        const mediaType = file.MEDIA_TYPE;
        const mediaData = file.MEDIA_DATA;
        
        // Set appropriate content type
        let contentType = 'application/octet-stream';
        if (mediaType === 'IMAGE') {
            if (fileName.toLowerCase().endsWith('.png')) contentType = 'image/png';
            else if (fileName.toLowerCase().endsWith('.gif')) contentType = 'image/gif';
            else if (fileName.toLowerCase().endsWith('.bmp')) contentType = 'image/bmp';
            else contentType = 'image/jpeg';
        } else if (mediaType === 'VIDEO') {
            contentType = 'video/mp4';
        }
        
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
        res.send(mediaData);
        
    } catch (error) {
        console.error('Error fetching file:', error);
        res.status(500).json({ error: 'Failed to fetch file' });
    } finally {
        if (connection) {
            try {
                await connection.close();
            } catch (error) {
                console.error('Error closing connection:', error);
            }
        }
    }
});

// API route to search media files by file type
app.get('/api/search', async (req, res) => {
  let connection;
  
  try {
    const { fileType } = req.query;
    
    connection = await oracledb.getConnection(dbConfig);
    
    let query = `
      SELECT media_id, file_name, media_type, 
             DBMS_LOB.getlength(media_data) AS size_bytes
      FROM media_storev 
      WHERE 1=1
    `;
    
    const params = {};
    
    // Only filter by fileType since that's the only metadata you have
    if (fileType && fileType !== 'all') {
      query += ' AND media_type = :fileType';
      params.fileType = fileType;
    }
    
    query += ' ORDER BY media_id';
    
    const result = await connection.execute(query, params, { outFormat: oracledb.OUT_FORMAT_OBJECT });
    
    const mediaFiles = result.rows.map(row => ({
      media_id: row.MEDIA_ID,
      file_name: row.FILE_NAME,
      media_type: row.MEDIA_TYPE,
      size_bytes: row.SIZE_BYTES
    }));
    
    res.json({
      success: true,
      data: mediaFiles,
      count: mediaFiles.length
    });
    
  } catch (error) {
    console.error('Database error:', error);
    res.status(500).json({
      success: false,
      error: 'Database query failed',
      message: error.message
    });
  } finally {
    if (connection) {
      try {
        await connection.close();
      } catch (error) {
        console.error('Error closing connection:', error);
      }
    }
  }
});


// Start server
app.listen(PORT, async () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📊 API endpoints available at http://localhost:${PORT}/api`);
  console.log(`🔍 Health check: http://localhost:${PORT}/api/health`);
  console.log(`📁 Media files: http://localhost:${PORT}/api/media`);
  
  // Test database connection on startup
  await testConnection();
});