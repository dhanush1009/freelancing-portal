import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDB(uri = env.mongodbUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 15000,
  });
  return mongoose.connection;
}
