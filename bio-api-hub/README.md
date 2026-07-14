# Bio API Integration Hub

A comprehensive platform for cross-database biological identifier mapping, validation, and quality control. Integrates multiple biological databases including UniProt, NCBI Gene, ChEMBL, PubChem, and more through BioThings Explorer.

## Features

- **Cross-Database Identifier Mapping**: Map biological identifiers across multiple databases using BioThings Explorer
- **Batch Processing**: Process multiple identifiers simultaneously with progress tracking
- **Data Validation**: Automated validation pipelines with customizable rules
- **Real-time Updates**: WebSocket-based real-time notifications for long-running operations
- **Caching Strategy**: Multi-level caching with Redis and in-memory storage
- **RESTful API**: Well-documented API endpoints for all operations
- **Modern UI**: React-based dashboard with real-time data visualization

## Architecture

```
bio-api-hub/
├── backend/           # Node.js/Express API server
│   ├── src/
│   │   ├── routes/    # API endpoints
│   │   ├── services/  # Business logic
│   │   ├── models/    # Database models
│   │   └── middleware/# Express middleware
├── frontend/          # React application
│   └── src/
│       ├── components/# Reusable UI components
│       ├── pages/     # Route pages
│       └── services/  # API client
└── docker-compose.yml # Docker orchestration
```

## Prerequisites

- Node.js 16+ 
- Docker and Docker Compose
- PostgreSQL 15+
- Redis 7+

## Quick Start

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/bio-api-hub.git
   cd bio-api-hub
   ```

2. **Start with Docker Compose**
   ```bash
   docker-compose up -d
   ```

   This will start:
   - PostgreSQL database on port 5432
   - Redis cache on port 6379
   - Backend API on port 3000
   - Frontend UI on port 5173
   - Bull Dashboard on port 3001
   - pgAdmin on port 5050

3. **Access the application**
   - Frontend: http://localhost:5173
   - API: http://localhost:3000
   - API Health: http://localhost:3000/health
   - Bull Dashboard: http://localhost:3001
   - pgAdmin: http://localhost:5050

## Development Setup

### Backend

```bash
cd backend
npm install
cp env.example .env
# Edit .env with your configuration
npm run dev
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Database Migrations

```bash
cd backend
npm run migrate
```

## API Documentation

### Mapping Endpoints

#### Map Single Identifier
```http
POST /api/v1/mapping/map
Content-Type: application/json

{
  "sourceId": "P12345",
  "sourceDB": "UniProt",
  "targetDB": "NCBIGene",
  "useCache": true,
  "saveToDB": true,
  "priority": "biothings"
}
```

#### Batch Map Identifiers
```http
POST /api/v1/mapping/batch-map
Content-Type: application/json

{
  "identifierList": ["P12345", "P67890"],
  "sourceDB": "UniProt",
  "targetDBs": ["NCBIGene", "ChEMBL"],
  "chunkSize": 50
}
```

#### Get Mapping Statistics
```http
GET /api/v1/mapping/stats?timeRange=30d
```

### WebSocket Events

Connect to WebSocket endpoint: `ws://localhost:3000`

Subscribe to events:
- `mapping:complete` - Single mapping completion
- `batch:progress` - Batch processing progress
- `validation:complete` - Validation completion
- `pipeline:update` - Pipeline status updates

## Configuration

### Environment Variables

Key environment variables (see `backend/env.example`):

- `DATABASE_URL`: PostgreSQL connection string
- `REDIS_URL`: Redis connection string
- `BIOTHINGS_API_URL`: BioThings Explorer API endpoint
- `JWT_SECRET`: Secret for JWT tokens
- `API_RATE_LIMIT`: Rate limit per window

### Database Schema

The application uses PostgreSQL with the following main tables:
- `identifier_mappings`: Stores all identifier mappings
- `validation_results`: Validation run results
- `pipeline_runs`: Pipeline execution history
- `cache_entries`: Persistent cache storage

## Testing

### Backend Tests
```bash
cd backend
npm test
```

### Frontend Tests
```bash
cd frontend
npm test
```

## Deployment

### Production Build

#### Backend
```bash
cd backend
docker build -t bio-api-hub-backend .
```

#### Frontend
```bash
cd frontend
npm run build
# Serve the dist folder with any static file server
```

### Docker Compose Production

```bash
docker-compose -f docker-compose.prod.yml up -d
```

## Performance Considerations

- **Caching**: Multi-level caching reduces external API calls
- **Batch Processing**: Process up to 1000 identifiers per batch
- **Rate Limiting**: Dynamic rate limiting based on user tier
- **Connection Pooling**: Database connection pooling for better performance

## Security

- JWT-based authentication
- Rate limiting per user/IP
- Input validation and sanitization
- SQL injection prevention
- XSS protection
- Helmet.js security headers

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Acknowledgments

- BioThings Explorer team for the excellent API
- UniProt, NCBI, ChEMBL, and PubChem for their public APIs
- The open-source community for the amazing tools and libraries

## Support

For issues, questions, or contributions, please open an issue on GitHub. 