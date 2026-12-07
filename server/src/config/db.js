import mongoose from 'mongoose';

const cached = (globalThis.__tyreflowMongoose ??= { conn: null, promise: null });

/**
 * Connect to MongoDB Atlas using MONGO_URI from environment.
 * Caches connection across warm serverless invocations.
 * @param {string} [uri]
 */
export async function connectDB(uri = process.env.MONGO_URI) {
  if (!uri) {
    throw new Error('MONGO_URI is not defined in environment variables');
  }
  if (mongoose.connection.readyState === 1) {
    return cached.conn || mongoose;
  }

  if (!cached.promise) {
    mongoose.set('strictQuery', true);
    cached.promise = mongoose
      .connect(uri, {
        maxPoolSize: 10,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 45000,
      })
      .then((conn) => {
        cached.conn = conn;
        return conn;
      })
      .catch((err) => {
        cached.promise = null;
        cached.conn = null;
        throw err;
      });
  }

  return cached.promise;
}
