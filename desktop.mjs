import './lib/offline.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {importChapters} from './lib/archive.mjs';
import {validBook,readJSON,writeJSON} from './lib/story.mjs';

try { os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
import {missingModels} from './lib/installation.mjs';
import {localCUDA,reviewerFile} from './lib/accelerator.mjs';
import {serve} from './lib/model-reuse.mjs';
async function translate({book,preset,mode:requested,files},models){
  const folder=path.join(import.meta.dirname,'books',book||'');
  if(!validBook(book)||!fs.existsSync(path.join(folder,'series.json'))) throw Error('Select a series first.');
  const input=path.join(folder,'input');
  fs.mkdirSync(input,{recursive:true});
  const digest=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  function add(file){
    if(!/\.(zip|cbz|png|jpe?g|webp)$/i.test(file)||!fs.statSync(file).isFile())
      throw Error('Choose a ZIP, CBZ, PNG, JPEG or WebP file.');
    const dest=path.join(input,path.basename(file));
    const size=fs.statSync(file).size;
    if(size>700e6)throw Error('Extract this large file manually. '+path.basename(file));
    if(fs.existsSync(dest)){
      if(fs.statSync(dest).size===size&&digest(file)===digest(dest))return;
      throw Error('A different file already has this name. Rename the new file first. '+path.basename(file));
    }
    const temp=path.join(folder,'.import-'+process.pid);
    fs.copyFileSync(file,temp,fs.constants.COPYFILE_EXCL);
    try {fs.renameSync(temp,dest);} finally {fs.rmSync(temp,{force:true});}
  }
  const config=path.join(import.meta.dirname,'settings.json');
  const settings=readJSON(config);
  const mode=requested||settings.profile;
  if(!['fast','quality'].includes(mode))throw Error('Choose Fast or Quality.');
  const missing=missingModels(mode,import.meta.dirname);
  if(mode==='quality'&&settings.review&&!fs.existsSync(reviewerFile({localCUDA:localCUDA(settings)})))missing.push('visual reviewer');
  if(missing.length)throw Error('Run 01_Setup.cmd and choose '+(mode==='fast'?'3 for Fast':'2 for Quality')+'. Missing: '+missing.join(', '));
  if(!Array.isArray(files))throw Error('Expected a file list.');
  for(const file of files){
    const existed=fs.existsSync(path.join(input,path.basename(file)));
    add(file);
    if(/\.(zip|cbz)$/i.test(file)){
      try {importChapters(input,path.basename(file));}
      catch(error){
        if(!existed)fs.unlinkSync(path.join(input,path.basename(file)));
        throw error;
      }
    }
  }
  importChapters(input);
  if(settings.profile!==mode||settings.lettering!==preset){
    if(['manga','classic'].includes(preset))settings.lettering=preset;
    writeJSON(config,{...settings,profile:mode});
  }
  const {runTranslation}=await import('./main.mjs');
  await runTranslation(['--book',book,'--profile',mode,'--new-only'],models);
}
try{
  process.env.RAPHAEL_DESKTOP='1';
  const [book,preset,mode]=process.argv.slice(2);
  if(book==='--worker'){
    const originalPath=process.env.PATH;
    await serve(process.stdin,async(job,models)=>{
      process.env.PATH=originalPath;
      await translate(job,models);
    },()=>console.log('\n\x1eRAPHAEL_DONE'));
  }else{
    const files=JSON.parse(fs.readFileSync(0,'utf8').replace(/^\uFEFF/,''));
    await translate({book,preset,mode,files});
  }
}catch(error){
  console.error(error.message);
  process.exitCode=1;
  // A failed worker must reach EOF even while the desktop awaits its reply.
  if(process.argv[2]==='--worker')process.stdin.destroy();
}
