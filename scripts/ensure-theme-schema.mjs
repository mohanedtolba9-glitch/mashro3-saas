import {spawnSync} from "node:child_process";
const common=["--yes","wrangler@4","d1","execute","mashro3-db","--remote","--config","wrangler.toml"];
function run(args,allowFailure=false){
 const result=spawnSync("npx",[...common,...args],{stdio:"inherit",shell:false});
 if(result.status!==0&&!allowFailure)process.exit(result.status||1);
 return result.status===0;
}
if(!run(["--command","SELECT theme_id FROM stores LIMIT 1"],true)){
 run(["--file","migrations/0007_payment_settings_and_themes.sql"]);
}
