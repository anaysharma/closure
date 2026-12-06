import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import {processWorkbook} from '../services/excelProcessor.js';
export function uploadWorkbook({uploadDirectory}){const temp=path.join(uploadDirectory,'_temp');fs.mkdirSync(temp,{recursive:true});const upload=multer({dest:temp,limits:{fileSize:120*1024*1024},fileFilter:(_req,file,cb)=>{const ok=path.extname(file.originalname).toLowerCase()==='.xlsx';cb(ok?null:new Error('Only XLSX files are supported.'),ok);}});return [upload.single('file'),async(req,res,next)=>{if(!req.file)return res.status(400).json({success:false,message:'Choose an XLSX file.'});try{const result=await processWorkbook(req.file.path,uploadDirectory);res.json({success:true,...result});}catch(error){next(error);}}];}
