import fs from 'node:fs';
if(!fs.existsSync('node_modules')){console.log('Checking previous packages.');process.exit(1);}
const lock=JSON.parse(fs.readFileSync('package-lock.json','utf8')).packages;
try{
 for(const [dir,entry] of Object.entries(lock)){
   if(!dir||entry.optional)continue;
   const pkg=JSON.parse(fs.readFileSync(dir+'/package.json','utf8'));
   if(pkg.version!==entry.version)throw Error('Version mismatch in '+dir);
 }
 for(const name of Object.keys(lock[''].dependencies))await import(name);
 const {createCanvas}=await import('@napi-rs/canvas');
 createCanvas(1,1);
 console.log('Installed packages match the lockfile.');
}catch(e){console.log('Package repair needed. '+e.message);process.exitCode=1;}
