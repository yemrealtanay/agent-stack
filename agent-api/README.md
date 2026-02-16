# Agent API - Modular Architecture

## 📁 Project Structure

```
agent-api/
├── src/
│   ├── config/
│   │   └── index.js              # Centralized configuration management
│   ├── services/
│   │   ├── llm.service.js        # LLM provider communication (Ollama/OpenAI)
│   │   ├── qdrant.service.js     # Vector database operations
│   │   └── task.service.js       # Task profiles and prompt building
│   ├── routes/
│   │   ├── health.route.js       # Health check endpoint
│   │   ├── code.route.js         # Code search endpoint
│   │   └── ask.route.js          # Main AI assistant endpoint
│   ├── middleware/
│   │   └── error.middleware.js   # Error handling middleware
│   ├── utils/
│   │   └── jira.utils.js         # Jira data normalization utilities
│   └── app.js                    # Express app setup and configuration
├── scripts/
│   ├── ingest.js                 # Code ingestion script
│   ├── ingest_v2.js              # Code ingestion v2
│   └── reindex-changed-files.js  # Incremental reindexing
├── server.js                     # Application entry point
├── server.js.backup              # Original monolithic server (backup)
├── package.json
└── Dockerfile
```

## 🏗️ Architecture Overview

### **Separation of Concerns**

The application follows a clean, modular architecture:

1. **Config Layer** (`src/config/`)
   - Centralized environment variable management
   - Configuration validation
   - Type-safe configuration objects

2. **Service Layer** (`src/services/`)
   - **LLM Service**: Handles communication with Ollama and OpenAI
   - **Qdrant Service**: Manages vector database operations for code search
   - **Task Service**: Manages task profiles, prompts, and instructions

3. **Route Layer** (`src/routes/`)
   - **Health Route**: System health and configuration info
   - **Code Route**: Manual code search endpoint
   - **Ask Route**: Main AI assistant with automatic code context

4. **Middleware Layer** (`src/middleware/`)
   - Error handling
   - Request validation (can be extended)

5. **Utils Layer** (`src/utils/`)
   - Reusable helper functions
   - Data transformation utilities

## 🚀 Getting Started

### Running the Application

```bash
# Development
node server.js

# Or with npm script (if configured)
npm start
```

### Environment Variables

See `docker-compose.yml` for all available environment variables:

- `PORT`: Server port (default: 8787)
- `LLM_PROVIDER`: ollama | openai
- `OPENAI_API_KEY`: Required for OpenAI and embeddings
- `OPENAI_MODEL`: OpenAI model name
- `ENABLE_CODE_CONTEXT`: Enable/disable code search
- `QDRANT_URL`: Qdrant database URL
- `REPOS`: Comma-separated list of repos

## 📚 API Endpoints

### `GET /health`
Returns system health and configuration.

### `POST /code/search`
Manual code search endpoint.

**Request:**
```json
{
  "query": "user authentication flow",
  "repo": "lifesycle-api",
  "limit": 5,
  "pathPrefix": "iceberg/V2",
  "minScore": 0.25
}
```

### `POST /ask`
Main AI assistant endpoint with automatic code context.

**Request:**
```json
{
  "task": "jira_service_triage",
  "input": {
    "issues": [...]
  },
  "code_query": "optional custom query"
}
```

**Available Tasks:**
- `jira_service_triage`: Jira Service Desk Triage
- `jira_sprint_planner`: Sprint Planning Agent
- `code_assistant`: Code-Aware Engineering Assistant

## 🔧 Development

### Adding a New Route

1. Create route file in `src/routes/`
2. Import and register in `src/app.js`

### Adding a New Service

1. Create service file in `src/services/`
2. Export functions with clear documentation
3. Import where needed (routes, other services)

### Adding a New Task

1. Edit `src/services/task.service.js`
2. Add new task to `TASKS` object with:
   - `title`: Task display name
   - `usesCodeContext`: Boolean flag
   - `instructions`: Array of instruction strings

## 🧪 Testing

```bash
# Test health endpoint
curl http://localhost:8787/health

# Test code search (if enabled)
curl -X POST http://localhost:8787/code/search \
  -H "Content-Type: application/json" \
  -d '{"query": "user authentication"}'

# Test ask endpoint
curl -X POST http://localhost:8787/ask \
  -H "Content-Type: application/json" \
  -d '{"task": "code_assistant", "input": "How does user login work?"}'
```

## 📦 Benefits of Modular Architecture

1. **Maintainability**: Each module has a single responsibility
2. **Testability**: Services can be tested in isolation
3. **Scalability**: Easy to add new features without touching existing code
4. **Reusability**: Services can be reused across different routes
5. **Readability**: Clear structure makes onboarding easier
6. **Debugging**: Easier to locate and fix issues

## 🔄 Migration Notes

The original monolithic `server.js` has been backed up as `server.js.backup`. The new modular structure maintains 100% API compatibility.

### Key Changes:
- ✅ All functionality preserved
- ✅ Same environment variables
- ✅ Same API endpoints and responses
- ✅ Better error handling
- ✅ Improved code organization

## 🛠️ Troubleshooting

If you encounter issues:

1. Check configuration: `GET /health`
2. Verify environment variables are set
3. Check logs for detailed error messages
4. Review `server.js.backup` if needed to compare behavior

## 📝 License

Internal project - see company guidelines.
