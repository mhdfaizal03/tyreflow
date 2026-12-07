import mongoose from 'mongoose';

/**
 * Connect to MongoDB Atlas using MONGO_URI from environment.
 * @param {string} [uri]
 */
export async function connectDB(uri = process.env.MONGO_URI) {
  if (!uri) {
    throw new Error('MONGO_URI is not defined in environment variables');
  }
  mongoose.set('strictQuery', true);
  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 12000,
    maxPoolSize: 15,
  });
  return conn;
}
