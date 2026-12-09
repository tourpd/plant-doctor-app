import { cropMatch, similarCrops } from "../app/v2/lib/crop";
import { rowsToProducts } from "../app/v2/lib/official";
import { sprayPlan } from "../app/v2/lib/logic";
const T: [string, string, boolean][] = [
 ["배추","배",false],["꽃양배추(브로콜리, 콜리플라워 포함)","배",false],["배","배",true],["감자","감",false],["감귤","감",false],["감(단감 포함)","감",true],["감(단감 포함)","단감",true],
 ["무화과","무",false],["소나무류","무",false],["무","무",true],["양파","파",false],["파(쪽파 포함)","파",true],["파(쪽파 포함)","대파",true],["파(쪽파 포함)","쪽파",true],["쪽파","대파",false],["비파","파",false],
 ["땅콩","콩",false],["콩","콩",true],["고추(단고추류 포함)","고추",true],["고추(단고추류 포함)","파프리카",true],["단고추류","고추",false],["고추","청양고추",true],["마늘","홍산마늘",true],
 ["토마토(방울토마토 포함)","방울토마토",true],["토마토","방울토마토",false],["들깨(잎)","깻잎",true],["들깨(씨)","깻잎",false],["상추","상추, 고추, 토마토",true],["고추(단고추류 포함)","상추, 고추, 토마토",true],["오이","상추, 고추, 토마토",false],
 ["배추·벼·파·마늘·양파 등","마늘",true],["감귤·사과·배·포도 등 과수류","배",true],["감귤·사과·배·포도 등 과수류","배추",false],["모든 작물","고추",true],["양배추","배추",false],["배추","양배추",false],["사과","사과",true],["벼","벼",true],["보리","벼",false],
];
let bad=0; for(const [r,m,w] of T){ if(cropMatch(r,m)!==w){bad++;console.log("FAIL",r,m,w);} } console.log("crop tests", T.length, "bad", bad);
console.log(similarCrops(["배추","양배추","배","꽃양배추"],"배"), similarCrops(["감자","감귤"],"감"));
const row=(o:any)=>({C_BRAND_NM:"캡틴",C_ITEM_NM:"x",C_CO_NM:"c",A_PRPS_REGVL:"살충제",...o});
const ps=rowsToProducts([
 row({C_CROP_NM:"마늘",C_APLCN_DSINST_NM:"뿌리응애",A_DLTN_MLTPL_REGVL:"2000배 1ℓ/㎡",C_USGQTY_REGVL:"2000배 1ℓ/㎡",C_USE_MTHD_REGVL:"월동 후 관주처리"}),
 row({C_CROP_NM:"마늘",C_APLCN_DSINST_NM:"뿌리응애b",A_DLTN_MLTPL_REGVL:"500배 -",C_USGQTY_REGVL:"500배 -",C_USE_MTHD_REGVL:"파종 전 침지처리"}),
 row({C_CROP_NM:"마늘",C_APLCN_DSINST_NM:"파총채",A_DLTN_MLTPL_REGVL:"2000배 -",C_USGQTY_REGVL:"2000배 -",C_USE_MTHD_REGVL:"발생 초부터 경엽처리"}),
 row({C_CROP_NM:"딸기",C_APLCN_DSINST_NM:"작은뿌리파리",A_DLTN_MLTPL_REGVL:"2000배 100㎖/주",C_USGQTY_REGVL:"2000배 100㎖/주",C_USE_MTHD_REGVL:"발생 초부터 관주처리"}),
 row({C_CROP_NM:"잔디",C_APLCN_DSINST_NM:"풍뎅이",A_DLTN_MLTPL_REGVL:"1000배 500ℓ/10a",C_USGQTY_REGVL:"1000배 500ℓ/10a",C_USE_MTHD_REGVL:"발생 초부터 관주처리"}),
 row({C_CROP_NM:"단고추류",C_APLCN_DSINST_NM:"온실가루이",A_DLTN_MLTPL_REGVL:"- 0.125㎖/주",C_USGQTY_REGVL:"- 0.125㎖/주",C_USE_MTHD_REGVL:"발생 초부터 관주처리(양액재배)"}),
 row({C_CROP_NM:"무",C_APLCN_DSINST_NM:"잡초",A_DLTN_MLTPL_REGVL:"- 120㎖/10a",C_USGQTY_REGVL:"- 120㎖/10a",C_USE_MTHD_REGVL:"토양처리"}),
],"마늘");
for(const u of ps[0].uses){ const pl=sprayPlan(u,{areaPyeong:300,sprayer:"등짐",tankL:20,crop:"마늘",product:"캡틴"}); console.log(u.crop,u.target,"|",u.timing,"|",pl.lines.join(" / "),"|",pl.basis.slice(0,90)); }
// 정답 대조: 관주(㎡당 1L)는 300평에 약 992L·496ml가 나와야 하고, 포기당 관주·침지는 밭 넓이 계산이 없어야 한다
const u = ps[0].uses;
const p0 = sprayPlan(u[0], { areaPyeong: 300, sprayer: "등짐", tankL: 20, crop: "마늘", product: "캡틴" });
const p1 = sprayPlan(u[1], { areaPyeong: 300, sprayer: "등짐", tankL: 20, crop: "마늘", product: "캡틴" });
if (bad || Math.round(p0.waterL ?? 0) !== 992 || p1.waterL !== null || p1.lines.length !== 1) { console.error("정답 대조 실패"); process.exit(1); }
console.log("정답 대조 통과");
