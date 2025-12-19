# 🚀 Dynamic Pricing Engine

An AI-powered dynamic pricing engine that automatically optimizes product prices based on demand, inventory, competitor analysis, and market conditions.

Built for the **Backend Reloaded Hackathon** by WeMakeDevs & MotiaDev.

## ✨ Features

- **AI-Powered Decisions**: Google ADK agents with Gemini analyze multiple factors to suggest optimal prices
- **Real-Time Analysis**: Continuous monitoring of demand signals, inventory levels, and market conditions
- **Event-Driven Architecture**: Built on Motia's workflow engine for reliable, scalable price optimization
- **Firebase Integration**: Secure, scalable data storage with Firestore
- **Automated Scheduling**: Hourly price analysis runs automatically 24/7
- **Beautiful Dashboard**: Real-time pricing dashboard built with Next.js

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          DYNAMIC PRICING ENGINE                          │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  ┌──────────────┐    ┌──────────────────────────────────────────────┐  │
│  │   Next.js    │    │              MOTIA BACKEND                    │  │
│  │  Dashboard   │◄───┤                                               │  │
│  │   (React)    │    │  ┌─────────┐  ┌─────────┐  ┌─────────────┐  │  │
│  └──────────────┘    │  │ API     │  │ Event   │  │ Cron        │  │  │
│                      │  │ Steps   │──┤ Steps   │──┤ Steps       │  │  │
│                      │  └─────────┘  └─────────┘  └─────────────┘  │  │
│                      │       │            │              │          │  │
│                      │       └────────────┼──────────────┘          │  │
│                      │                    │                          │  │
│                      │              ┌─────▼─────┐                    │  │
│                      │              │  Streams  │                    │  │
│                      │              └───────────┘                    │  │
│                      └──────────────────────────────────────────────┘  │
│                                          │                              │
│                      ┌───────────────────┼───────────────────┐         │
│                      │                   │                   │         │
│                ┌─────▼─────┐       ┌─────▼─────┐      ┌─────▼─────┐  │
│                │  Firebase │       │ Google    │      │ External   │  │
│                │ Firestore │       │ ADK Agent │      │ Data       │  │
│                └───────────┘       │ (Gemini)  │      │ Sources    │  │
│                                    └───────────┘      └───────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

## 📊 Pricing Workflow

1. **Trigger**: API request or scheduled cron job
2. **Data Collection**: Fetch product, inventory, sales data from Firebase
3. **Demand Analysis**: Calculate pricing factors (demand, inventory, velocity, competitors)
4. **AI Decision**: Google ADK agent analyzes and recommends optimal price
5. **Update**: Store new price in Firebase
6. **Notify**: Push update to real-time stream for dashboard

## 🛠️ Tech Stack

| Component | Technology |
|-----------|------------|
| Backend Orchestration | [Motia](https://motia.dev) |
| AI Agent | [Google ADK](https://google.github.io/adk-docs/) + Gemini |
| Database | Firebase Firestore |
| Frontend | Next.js + TailwindCSS |
| Language | TypeScript, Python |

## 📁 Project Structure

```
DynamicPricing/
├── backend/                    # Motia backend
│   ├── src/
│   │   ├── pricing/           # Pricing workflow steps
│   │   │   ├── analyze-price-api.step.ts    # API trigger
│   │   │   ├── get-price-api.step.ts        # Get price data
│   │   │   ├── get-products-api.step.ts     # List products
│   │   │   ├── update-price-api.step.ts     # Manual override
│   │   │   ├── collect-data.step.ts         # Collect data
│   │   │   ├── analyze-demand.step.ts       # Analyze demand
│   │   │   ├── ai-decision.step.ts          # AI decision
│   │   │   ├── update-firebase.step.ts      # Update DB
│   │   │   └── scheduled-analysis.cron.step.ts  # Hourly cron
│   │   ├── services/
│   │   │   └── firebase.service.ts          # Firebase service
│   │   └── streams/
│   │       └── pricing-updates.stream.ts    # Real-time stream
│   ├── motia.config.ts
│   └── package.json
├── frontend/                   # Next.js frontend
│   └── src/pages/
│       ├── index.js           # Landing page
│       ├── dashboard.js       # Pricing dashboard
│       └── products.js        # Product management
├── agents/                     # Python AI agents
│   ├── pricing_agent.py       # Google ADK pricing agent
│   └── requirements.txt
└── README.md
```

## 🚀 Getting Started

### Prerequisites

- Node.js 18+
- Python 3.10+
- Firebase project with Firestore enabled
- Google AI API key (Gemini)

### 1. Clone & Install

```bash
# Clone the repository
git clone <your-repo-url>
cd DynamicPricing

# Install backend dependencies
cd backend
npm install

# Install frontend dependencies
cd ../frontend
npm install

# Install Python agent dependencies
cd ../agents
pip install -r requirements.txt
```

### 2. Configure Environment

```bash
# Backend (.env)
cp backend/.env.example backend/.env
# Edit backend/.env with your Firebase and Gemini credentials

# Frontend (.env.local)
cp frontend/.env.example frontend/.env.local

# Agents (.env)
cp agents/.env.example agents/.env
# Add your GEMINI_API_KEY
```

### 3. Firebase Setup

1. Create a Firebase project at [console.firebase.google.com](https://console.firebase.google.com)
2. Enable Firestore Database
3. Create a service account and download the JSON key
4. Add credentials to `backend/.env`

### 4. Start the Application

```bash
# Terminal 1: Start Motia backend
cd backend
npm run dev

# Terminal 2: Start Next.js frontend
cd frontend
npm run dev
```

### 5. Seed Demo Data

```bash
# POST to seed endpoint
curl -X POST http://localhost:3010/seed
```

### 6. Access the Application

- **Frontend**: http://localhost:3000
- **Dashboard**: http://localhost:3000/dashboard
- **Motia Workbench**: http://localhost:3010/workbench

## 📡 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/products` | List all products |
| `GET` | `/pricing/:productId` | Get pricing data for a product |
| `POST` | `/pricing/analyze` | Trigger price analysis |
| `POST` | `/pricing/update` | Manual price override |
| `GET` | `/pricing/updates` | Get recent pricing updates |
| `POST` | `/seed` | Seed database with demo data |

## 🔄 Event Flow

```
pricing.analysis.requested
        │
        ▼
  ┌─────────────┐
  │ Collect Data│  → Fetches product, inventory, sales from Firebase
  └──────┬──────┘
         │
         ▼
pricing.data.collected
         │
         ▼
  ┌──────────────┐
  │Analyze Demand│  → Calculates pricing factors and recommendation
  └──────┬───────┘
         │
         ▼
pricing.demand.analyzed
         │
         ▼
  ┌────────────┐
  │AI Decision │  → Google ADK agent makes final decision
  └──────┬─────┘
         │
         ▼
pricing.decision.made
         │
         ▼
  ┌───────────────┐
  │Update Firebase│  → Stores new price, records history
  └───────┬───────┘
          │
          ▼
  pricing.updated
          │
          ▼
    Dashboard Stream → Real-time frontend updates
```

## 🧠 Pricing Factors

The algorithm considers:

| Factor | Weight | Description |
|--------|--------|-------------|
| Demand | 30% | Based on demand score (0-100) |
| Inventory | 25% | Days of stock remaining |
| Velocity | 20% | Sales trend (accelerating/stable/decelerating) |
| Competitor | 15% | Price difference vs competitors |
| Margin | 10% | Minimum margin protection |

## 🏆 Hackathon Submission

This project was built for the **Backend Reloaded Hackathon** by WeMakeDevs & MotiaDev.

### Judging Criteria Alignment

- **Real-World Impact**: Dynamic pricing is used by major retailers (Amazon, airlines, Uber) - this democratizes it for smaller businesses
- **Creativity**: Novel combination of event-driven architecture with AI agents for pricing decisions
- **Technical Excellence**: Clean architecture, proper separation of concerns, real-time updates

## 📝 License

MIT License - feel free to use this for your own projects!

## 🙏 Acknowledgments

- [Motia](https://motia.dev) for the amazing workflow orchestration framework
- [Google ADK](https://google.github.io/adk-docs/) for the AI agent framework
- [Firebase](https://firebase.google.com) for the database infrastructure
- [WeMakeDevs](https://wemakedevs.org) & MotiaDev for organizing the hackathon
