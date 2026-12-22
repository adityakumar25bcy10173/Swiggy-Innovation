import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';

const app=express(); app.use(cors()); app.use(express.json());
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const pool=process.env.DATABASE_URL ? new pg.Pool({connectionString:process.env.DATABASE_URL}) : null;
if(pool){const schema=await readFile(path.join(root,'server','schema.sql'),'utf8');await pool.query(schema);}
const stages=['Booking confirmed','Delivery partner assigned','Partner arriving at pickup location','Tiffin collected','Out for delivery','Delivered successfully'];
app.get('/api/health',async(_req,res)=>{try{if(pool)await pool.query('SELECT 1');res.json({ok:true,database:pool?'connected':'demo mode'});}catch{res.status(503).json({ok:false,database:'unavailable'});}});
app.post('/api/bookings',async(req,res)=>{const b=req.body;const required=['pickupAddress','pickupName','pickupPhone','dropAddress','destinationName','recipientName','recipientPhone','date','slot'];if(required.some(k=>!String(b[k]||'').trim()))return res.status(400).json({error:'Please complete all required fields.'});if(b.pickupAddress.trim().toLowerCase()===b.dropAddress.trim().toLowerCase())return res.status(400).json({error:'Pickup and destination must be different.'});const count=Math.max(1,Math.min(10,Number(b.count)||1)),km=Math.max(2,Number(b.distanceKm)||6),price=35+Math.round(km*8)+Math.max(0,count-1)*10,code='TIF-'+randomBytes(3).toString('hex').toUpperCase();try{let booking={orderCode:code,...b,count,distanceKm:km,price,statusIndex:0};if(pool){const q=await pool.query(`INSERT INTO bookings(order_code,pickup_address,pickup_details,pickup_name,pickup_phone,drop_address,destination_name,recipient_name,recipient_phone,delivery_date,delivery_slot,tiffin_count,instructions,distance_km,price_rupees) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,[code,b.pickupAddress,b.pickupDetails||'',b.pickupName,b.pickupPhone,b.dropAddress,b.destinationName,b.recipientName,b.recipientPhone,b.date,b.slot,count,b.instructions||'',km,price]);booking={...booking,id:q.rows[0].id};}res.status(201).json({booking,stages});}catch(e){console.error(e);res.status(500).json({error:'Could not save booking. Check your database connection.'});}});
app.patch('/api/bookings/:code/status',async(req,res)=>{const next=Math.max(0,Math.min(5,Number(req.body.statusIndex)));try{if(pool){const q=await pool.query('UPDATE bookings SET status_index=$1 WHERE order_code=$2 RETURNING *',[next,req.params.code]);if(!q.rowCount)return res.status(404).json({error:'Order not found.'});}res.json({statusIndex:next,status:stages[next]});}catch{res.status(500).json({error:'Status update failed.'});}});
app.get('/api/bookings/:code',async(req,res)=>{try{if(!pool)return res.status(404).json({error:'Demo booking is stored in your browser.'});const q=await pool.query('SELECT * FROM bookings WHERE order_code=$1',[req.params.code]);if(!q.rowCount)return res.status(404).json({error:'Order not found.'});res.json({booking:q.rows[0]});}catch{res.status(500).json({error:'Could not load booking.'});}});
app.use(express.static(path.join(root,'dist')));
app.get('*',(_req,res)=>res.sendFile(path.join(root,'dist','index.html')));
app.listen(process.env.PORT||4000,()=>console.log(`Tiffin API listening on ${process.env.PORT||4000}`));

