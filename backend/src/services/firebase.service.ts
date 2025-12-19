import { initializeApp, cert, getApps, App } from 'firebase-admin/app';
import { getFirestore, Firestore, FieldValue } from 'firebase-admin/firestore';

// Types
export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  basePrice: number;
  currentPrice: number;
  minPrice: number;
  maxPrice: number;
  costPrice: number;
  imageUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Inventory {
  productId: string;
  quantity: number;
  reorderLevel: number;
  lastRestocked: Date;
  updatedAt: Date;
}

export interface PriceHistory {
  id?: string;
  productId: string;
  oldPrice: number;
  newPrice: number;
  reason: string;
  demandScore: number;
  inventoryLevel: number;
  competitorPrice?: number;
  confidence: number;
  timestamp: Date;
}

export interface SalesData {
  productId: string;
  date: Date;
  quantity: number;
  revenue: number;
  averagePrice: number;
}

export interface DemandSignal {
  productId: string;
  source: string;
  signal: 'high' | 'medium' | 'low';
  score: number;
  metadata: Record<string, any>;
  timestamp: Date;
}

// Singleton Firebase instance
let app: App | null = null;
let firestore: Firestore | null = null;

function getFirebaseApp(): App {
  if (app) return app;
  
  const apps = getApps();
  if (apps.length > 0) {
    app = apps[0];
    return app;
  }

  // Try individual env variables first (FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY)
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (projectId && clientEmail && privateKey) {
    try {
      // Handle escaped newlines in private key
      const formattedPrivateKey = privateKey.replace(/\\n/g, '\n');
      
      app = initializeApp({
        credential: cert({
          projectId,
          clientEmail,
          privateKey: formattedPrivateKey,
        }),
        projectId,
      });
      console.log('Firebase initialized with individual credentials');
      return app;
    } catch (error) {
      console.error('Failed to initialize Firebase with individual credentials:', error);
    }
  }

  // Try JSON service account string
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  
  if (serviceAccount) {
    try {
      const credentials = JSON.parse(serviceAccount);
      // Handle escaped newlines in private key
      if (credentials.private_key) {
        credentials.private_key = credentials.private_key.replace(/\\n/g, '\n');
      }
      app = initializeApp({
        credential: cert(credentials),
        projectId: credentials.project_id,
      });
      console.log('Firebase initialized with service account JSON');
      return app;
    } catch (error) {
      console.error('Failed to parse Firebase service account:', error);
    }
  }

  // Fall back to default credentials (for local development with emulator)
  console.warn('No Firebase credentials found, using default project ID');
  app = initializeApp({
    projectId: projectId || 'dynamic-pricing-demo',
  });
  
  return app;
}

function getDb(): Firestore {
  if (firestore) return firestore;
  
  const firebaseApp = getFirebaseApp();
  firestore = getFirestore(firebaseApp);
  
  // Connect to emulator if configured
  if (process.env.FIRESTORE_EMULATOR_HOST) {
    console.log('Using Firestore emulator:', process.env.FIRESTORE_EMULATOR_HOST);
  }
  
  return firestore;
}

// Export db getter for batch operations
export const db = {
  batch: () => getDb().batch(),
  collection: (name: string) => getDb().collection(name),
};

// ============================================
// Product Operations
// ============================================

export async function getProduct(productId: string): Promise<Product | null> {
  const db = getDb();
  const doc = await db.collection('products').doc(productId).get();
  
  if (!doc.exists) return null;
  
  return { id: doc.id, ...doc.data() } as Product;
}

export async function getAllProducts(): Promise<Product[]> {
  const db = getDb();
  const snapshot = await db.collection('products').get();
  
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
}

export async function getProductsByCategory(category: string): Promise<Product[]> {
  const db = getDb();
  const snapshot = await db.collection('products')
    .where('category', '==', category)
    .get();
  
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
}

export async function updateProductPrice(
  productId: string, 
  newPrice: number
): Promise<void> {
  const db = getDb();
  await db.collection('products').doc(productId).update({
    currentPrice: newPrice,
    updatedAt: FieldValue.serverTimestamp(),
  });
}

export async function createProduct(product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const db = getDb();
  const docRef = await db.collection('products').add({
    ...product,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  return docRef.id;
}

// ============================================
// Inventory Operations
// ============================================

export async function getInventory(productId: string): Promise<Inventory | null> {
  const db = getDb();
  const doc = await db.collection('inventory').doc(productId).get();
  
  if (!doc.exists) return null;
  
  return { productId: doc.id, ...doc.data() } as Inventory;
}

export async function updateInventory(
  productId: string, 
  quantity: number
): Promise<void> {
  const db = getDb();
  await db.collection('inventory').doc(productId).set({
    productId,
    quantity,
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

export async function getAllInventory(): Promise<Inventory[]> {
  const db = getDb();
  const snapshot = await db.collection('inventory').get();
  
  return snapshot.docs.map(doc => ({ productId: doc.id, ...doc.data() } as Inventory));
}

// ============================================
// Price History Operations
// ============================================

export async function recordPriceChange(priceHistory: Omit<PriceHistory, 'id'>): Promise<string> {
  const db = getDb();
  const docRef = await db.collection('priceHistory').add({
    ...priceHistory,
    timestamp: FieldValue.serverTimestamp(),
  });
  return docRef.id;
}

export async function getPriceHistory(
  productId: string, 
  limit: number = 50
): Promise<PriceHistory[]> {
  const db = getDb();
  const snapshot = await db.collection('priceHistory')
    .where('productId', '==', productId)
    .orderBy('timestamp', 'desc')
    .limit(limit)
    .get();
  
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as PriceHistory));
}

// ============================================
// Sales Data Operations
// ============================================

export async function getSalesData(
  productId: string, 
  days: number = 7
): Promise<SalesData[]> {
  const db = getDb();
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  
  const snapshot = await db.collection('sales')
    .where('productId', '==', productId)
    .where('date', '>=', startDate)
    .orderBy('date', 'desc')
    .get();
  
  return snapshot.docs.map(doc => doc.data() as SalesData);
}

export async function recordSale(sale: SalesData): Promise<void> {
  const db = getDb();
  await db.collection('sales').add(sale);
}

export async function getRecentSalesVolume(productId: string, days: number = 7): Promise<number> {
  const salesData = await getSalesData(productId, days);
  return salesData.reduce((total, sale) => total + sale.quantity, 0);
}

// ============================================
// Demand Signals Operations
// ============================================

export async function recordDemandSignal(signal: DemandSignal): Promise<void> {
  const db = getDb();
  await db.collection('demandSignals').add({
    ...signal,
    timestamp: FieldValue.serverTimestamp(),
  });
}

export async function getRecentDemandSignals(
  productId: string, 
  hours: number = 24
): Promise<DemandSignal[]> {
  const db = getDb();
  const startTime = new Date();
  startTime.setHours(startTime.getHours() - hours);
  
  const snapshot = await db.collection('demandSignals')
    .where('productId', '==', productId)
    .where('timestamp', '>=', startTime)
    .orderBy('timestamp', 'desc')
    .get();
  
  return snapshot.docs.map(doc => doc.data() as DemandSignal);
}

// ============================================
// Aggregated Data for Pricing
// ============================================

export interface PricingData {
  product: Product;
  inventory: Inventory | null;
  salesLast7Days: number;
  salesTrend: 'increasing' | 'decreasing' | 'stable';
  demandScore: number;
  recentPriceChanges: PriceHistory[];
}

export async function getPricingData(productId: string): Promise<PricingData | null> {
  const product = await getProduct(productId);
  if (!product) return null;
  
  const [inventory, salesData, priceHistory, demandSignals] = await Promise.all([
    getInventory(productId),
    getSalesData(productId, 7),
    getPriceHistory(productId, 5),
    getRecentDemandSignals(productId, 24),
  ]);
  
  // Calculate sales volume
  const salesLast7Days = salesData.reduce((total, sale) => total + sale.quantity, 0);
  
  // Calculate sales trend
  const midpoint = Math.floor(salesData.length / 2);
  const recentSales = salesData.slice(0, midpoint).reduce((t, s) => t + s.quantity, 0);
  const olderSales = salesData.slice(midpoint).reduce((t, s) => t + s.quantity, 0);
  
  let salesTrend: 'increasing' | 'decreasing' | 'stable' = 'stable';
  if (recentSales > olderSales * 1.1) salesTrend = 'increasing';
  else if (recentSales < olderSales * 0.9) salesTrend = 'decreasing';
  
  // Calculate demand score (0-100)
  const avgDemandScore = demandSignals.length > 0
    ? demandSignals.reduce((t, s) => t + s.score, 0) / demandSignals.length
    : 50; // Default to neutral
  
  return {
    product,
    inventory,
    salesLast7Days,
    salesTrend,
    demandScore: Math.round(avgDemandScore),
    recentPriceChanges: priceHistory,
  };
}

// ============================================
// Batch Operations for Dashboard
// ============================================

export async function getDashboardData(): Promise<{
  products: Product[];
  inventoryMap: Map<string, Inventory>;
  totalProducts: number;
  lowStockCount: number;
  avgPriceChange24h: number;
}> {
  const db = getDb();
  
  const [products, inventorySnapshot, recentPriceChanges] = await Promise.all([
    getAllProducts(),
    db.collection('inventory').get(),
    db.collection('priceHistory')
      .where('timestamp', '>=', new Date(Date.now() - 24 * 60 * 60 * 1000))
      .get(),
  ]);
  
  const inventoryMap = new Map<string, Inventory>();
  inventorySnapshot.docs.forEach(doc => {
    inventoryMap.set(doc.id, { productId: doc.id, ...doc.data() } as Inventory);
  });
  
  const lowStockCount = Array.from(inventoryMap.values())
    .filter(inv => inv.quantity <= (inv.reorderLevel || 10)).length;
  
  const priceChanges = recentPriceChanges.docs.map(doc => doc.data() as PriceHistory);
  const avgPriceChange = priceChanges.length > 0
    ? priceChanges.reduce((t, p) => t + ((p.newPrice - p.oldPrice) / p.oldPrice * 100), 0) / priceChanges.length
    : 0;
  
  return {
    products,
    inventoryMap,
    totalProducts: products.length,
    lowStockCount,
    avgPriceChange24h: Math.round(avgPriceChange * 100) / 100,
  };
}

// ============================================
// Recent Price Changes for Dashboard
// ============================================

export async function getRecentPriceChanges(limit: number = 50): Promise<PriceHistory[]> {
  const db = getDb();
  
  const snapshot = await db.collection('priceHistory')
    .orderBy('timestamp', 'desc')
    .limit(limit)
    .get();
  
  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data(),
    timestamp: doc.data().timestamp?.toDate?.() || doc.data().timestamp,
  } as PriceHistory));
}

// Export singleton getter
export { getDb, getFirebaseApp };
