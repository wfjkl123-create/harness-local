# 广告教学参考图片包：逐文件核对

原包：`/Users/wangfan/Downloads/spec-commercial-reference-images-complete.zip`。只读解包和分析；未改原包，未更改任何 Skill 或生产项目。

**72 个文件，全部为 WebP；按 SHA256 与解码后的像素两种检查，均得到 66 个唯一内容、5 组完全重复，合计 6 份重复副本。没有文本提示词、脚本、视频或音频。**

阅读范围：全部 66 张唯一图已在 6 张带编号/文件名/尺寸联系表中目视检查，鞋四面图、站位草图、两套独立服装图，以及4张护具状态对照人物板另打开原图核对。以下不是对每个像素/图中文字的穷尽OCR，不是对广告成片的审片。人物的“母亲、父亲、裁判、教练”等身份属于文件命名，画面只能证明外形。没有作者教学视频或运行日志，无法从这些静帧验证生成方法的实际成功率、表演、剪辑与声音。

## 对我们最有用的做法

1. **一份图只承担它擅长的任务。** 人物板负责脸和整体穿搭；独立服装图负责版型/图案；鞋图负责鞋型；logo图负责标志；场景图负责空间和光；火柴人草图负责位置。它们不是互相替代的“万能参考”。
2. **同一个人，按剧情保存不同穿着状态。** 男子有居家、训练背心、训练上衣、比赛服、休闲装；女子有居家、街头、比赛、舞蹈裙；男孩有日常、连帽衫、球衣。图中可见这种组织方式，但未见完整身份ID/采用版本表。
3. **多视图按任务补。** 脸部近景与正背身体便于看人和衣服；侧脸/三分之二角度对换机位有用。鞋四格明确左右内外。这不证明每条日常广告都需要全套多视图。
4. **产品细节从人物图中独立出来。** 球衣的Nerdy23、PEDRINHO、号码、拼接、袖标位置都单独有图；比只让模型“照着这人穿”更容易明确保护目标。实际商品仍需实物权威，AI参考不能自动成为商品真相。
5. **只把实际可见的空间连接当事实。** 71客厅能看到拱门后的厨房；21走廊和41餐厅则不能仅凭名称宣称相连。

## 明显缺口与容易误用之处

- **原图补看后的具体差异：** 50比赛服带右膝护具，24/53不带，必须按剧情状态分别保留。6训练背心图正面有护具、背面却无对应护具；4背面有对应护具。说明原资产本身也需要检查，不能因教程提供就当成无冲突正确答案。

- **没有资产到镜头的绑定表。** reference_哈希.webp 很难看名字知道用处；人物图与鞋图冲突时谁优先，必须另写。
- **近似版本混杂。** 1/7/18舞蹈房、15/20桥面、4/6训练人物、17/42居家女子、37/65西装男子视觉接近但非完全相同；不能因为较大、叫final或序号更大就选为权威。
- **logo存在不同版本。** 9双轮廓、69探索轮廓、70单C形；不能把它们全作为同一品牌标志约束。
- **鞋有不同款。** 27米白棕底与52灰白厚底差异明确；人物板里的鞋也不能默认为最高优先级。
- **草图没有图例。** 48的黄、蓝人没有姓名、箭头或距离，不足以推断他们是谁、看哪、怎么走；只能确定画面相对位置。
- **静帧不能保证动作。** 舞裙图不是舞蹈参考，护膝图不是受伤/治疗证据，球场图不是扑救动作。
- **群像图无法锁每张脸。** 16/23球队多人小图适合队服与群体外观，重要近景人物需另有身份依据。
- **TVC式氛围不是默认审美。** 多数场景有暗调冷暖光；日常短视频是否采用取决于看清商品、动作和情绪，而不是统一套暗调。

## 完全重复：保留原名与来源，只在实际调用时去重

- `prop_nerd_note.webp` = `reference_eb166ec63a9c2d67.webp`
- `char_schoolboy_hoodie.webp` = `char_boy_hoodie.webp`
- `reference_22a6df873d2032a7.webp` = `char_goalkeeper_match.webp`
- `reference_9af43142dd3cfbc2.webp` = `reference_43a53952a642f35e.webp` = `char_dancer_street.webp`
- `reference_6a5bfb293b5a2c7a.webp` = `char_dancer_ballet.webp`

## 逐文件明细

尺寸、文件 SHA256、解码像素 SHA256 见 `asset-manifest.json`。下表编号对应压缩包原顺序；所有72个文件均有记录。

|编号|文件|可见内容|建议职责与限制|
|---|---|---|---|
|01|[loc_dance_practice_studio.webp](assets/loc_dance_practice_studio.webp)|宽阔空舞蹈房：木地板、窗、镜面与横梁，偏暗冷光。|场景：空间和照明基准；与7、18视觉相近，不能当三个独立场景。|
|02|[char_goalkeeper_home.webp](assets/char_goalkeeper_home.webp)|卷发成年男子脸部特写＋灰背心短裤的正背身，赤脚。|人物状态：身份与居家服装分开看；画面不能证明他在剧情里的职业或情绪。|
|03|[prop_nerd_note.webp](assets/prop_nerd_note.webp)|写有NERD的方格纸、卡通涂鸦和贴纸/胶带痕迹。|道具：关键文字可单独给参考；纸张含义要由剧本说明，不能从图推断霸凌剧情。|
|04|[char_goalkeeper_training_bib.webp](assets/char_goalkeeper_training_bib.webp)|卷发男子肖像＋绿色训练背心、黑短裤、手套、白袜和单膝护具正背面。|人物状态：训练状态服装基准；鞋、护具职责需要明确，不能只写照抄人物图。|
|05|[loc_pitch_morning_after_rain.webp](assets/loc_pitch_morning_after_rain.webp)|蓝调时段足球场、跑道、看台、坡上建筑，场边有小人物。|场景：地点/时间氛围；文件名说雨后清晨，图像本身不能证实具体时刻与雨后。|
|06|[reference_3ba96f3eb6edfe2d.webp](assets/reference_3ba96f3eb6edfe2d.webp)|训练背心人物板：正面右膝有灰护具；背面两膝却都未显示对应护具。|人物状态：原图补看发现正背状态不一致，不能作为无冲突权威；4的背面有对应灰护具，二者不应当纯压缩副本。|
|07|[reference_2dcc3a272e97afcb.webp](assets/reference_2dcc3a272e97afcb.webp)|窗边木地板舞蹈房，视觉上与1同一布局。|场景：不同分辨率/图像版本，不是额外必需资产。|
|08|[char_dancer_battle.webp](assets/char_dancer_battle.webp)|戴绿色头巾女子两张面部角度＋宽松印花上衣、绿色长裤全身。|人物状态：脸和完整穿搭分别覆盖；512方图的人脸与鞋可用信息有限。|
|09|[logo_double_outline.webp](assets/logo_double_outline.webp)|黑底白色双层横向椭圆轮廓，上方有开口。|标志：独立logo候选；不能与69、70当成同一版本同时约束。|
|10|[reference_54f33e1b504699ae.webp](assets/reference_54f33e1b504699ae.webp)|白色真无线耳机与打开的充电盒，灰背景。|道具：耳机形状可独立固定；hash文件名不说明所属角色、使用镜头和功能。|
|11|[loc_schoolboy_bedroom.webp](assets/loc_schoolboy_bedroom.webp)|小卧室含床、电脑桌、窗、衣柜，日光偏暗。|场景：生活空间参考；单一角度不构成可走动的完整平面图。|
|12|[char_schoolboy_hoodie.webp](assets/char_schoolboy_hoodie.webp)|戴圆眼镜男孩面部＋深蓝连帽衫、卡其裤正背身。|人物状态：同一人物服装状态；不要把图中中性表情固定成全部表演。|
|13|[reference_be6ee86b33499157.webp](assets/reference_be6ee86b33499157.webp)|卷发男子穿深青蓝上衣、黑短裤、手套、白袜及护具的正背人物板。|人物状态：比4少训练背心；说明服装状态不同，不应合并成含糊的一套服装。|
|14|[char_boy_hoodie.webp](assets/char_boy_hoodie.webp)|与12完全相同。|人物状态：SHA256和解码像素均相同；保留原名索引，使用时不重复绑定。|
|15|[loc_dance_bridge.webp](assets/loc_dance_bridge.webp)|高楼旁红栏杆步行桥/平台，蓝调天色。|场景：场景几何与色调；与20视觉相近，不是动作参考。|
|16|[char_team_opponent.webp](assets/char_team_opponent.webp)|红黑条纹球衣球队的正背两排站立图，含一位灰衣球员。|群体人物：团队服装/群体外观可统一；单人脸很小，不适合每位球员近景身份锁定。|
|17|[char_dancer_home.webp](assets/char_dancer_home.webp)|卷发女子脸部＋宽松灰色居家套装正背身。|人物状态：与8外观有可比性但服装不同；衣服状态单独记录。|
|18|[loc_ballet_studio_final.webp](assets/loc_ballet_studio_final.webp)|宽舞蹈房，窗、木地板、梁柱与1/7相近，2720×1536。|场景：高分辨率不自动证明是最新批准版；名称final不能替代采用记录。|
|19|[loc_esports_tournament.webp](assets/loc_esports_tournament.webp)|舞台灯光下排列的电脑、电竞椅及显示器。|场景：比赛场地气氛；单图不能证明摄像机可在桌椅之间自由穿行。|
|20|[reference_2299a7ad49a27ffe.webp](assets/reference_2299a7ad49a27ffe.webp)|红栏杆、高楼的桥面/平台，与15视觉相近，分辨率更高。|场景：应明确与15谁是场景权威；不能把两个导出自动当作两个地点。|
|21|[loc_dancer_home_hallway.webp](assets/loc_dancer_home_hallway.webp)|暗暖色家居走廊，墙灯、画框、远端门洞。|场景：灯光与相邻空间衔接参考；与餐厅是否连通尚需明确，不能凭房间名补全户型。|
|22|[prop_phone.webp](assets/prop_phone.webp)|黑色手机正背面，正面屏显18:42，背面双镜头。|道具：道具形状和屏幕文字；若故事时间不同，需要明确是否改屏显。|
|23|[char_team_home.webp](assets/char_team_home.webp)|青色球衣球队正背两排，号码、球袜、人物身高各异。|群体人物：团队造型基准；不是每个队员的高精度人脸库。|
|24|[reference_22a6df873d2032a7.webp](assets/reference_22a6df873d2032a7.webp)|卷发男子肖像＋荧绿比赛服、1号、PEDRINHO、手套正背身。|人物状态：独立比赛造型；衣服文字与标志要与47、50核对权威。|
|25|[goalkeeper_casting_01.webp](assets/goalkeeper_casting_01.webp)|戴黑帽卷发男子肖像，白衬衫、深色马甲、灰裤正背身。|选角候选：同造型下选人/脸部比较；不能从文件序号判断是否采用。|
|26|[reference_ecb8a5528f73fcf9.webp](assets/reference_ecb8a5528f73fcf9.webp)|带蓝色栏杆的球场侧面，蓝天/暮色和黄色看台。|场景：可作为另一场边机位；与5、68的时间、方向和场地是否相同仍需核对。|
|27|[prop_dancer_battle_sneakers.webp](assets/prop_dancer_battle_sneakers.webp)|米白皮面、棕胶底低帮鞋四格，文字分别标左外、右外、左内、右内。|鞋履：左右/内外明确，有缝线、鞋带和侧logo；图仍需核对内外是否符合真实商品，不能标签正确就认定结构正确。|
|28|[reference_eb166ec63a9c2d67.webp](assets/reference_eb166ec63a9c2d67.webp)|与3纸条完全相同。|道具：SHA和解码像素相同；不能当额外故事证据。|
|29|[loc_school_hallway.webp](assets/loc_school_hallway.webp)|明亮学校走廊，左侧窗与花盆、右侧门与柜子。|场景：空间/方向/自然光基准；人物站位需要另外说明。|
|30|[loc_lan_room.webp](assets/loc_lan_room.webp)|蓝色暗光电脑房，桌椅、显示器、立柱与门洞。|场景：室内氛围与通道；不能仅从文件名认定已完成某电竞事件。|
|31|[loc_dancer_locker_room.webp](assets/loc_dancer_locker_room.webp)|黄色储物柜、绿色墙、木长凳和高窗的更衣室。|场景：可见地理关系；不可假定与舞蹈房门直接相连。|
|32|[char_dancer_mother.webp](assets/char_dancer_mother.webp)|女子完整正身＋四个侧面/三分之二脸角度，紫红衬衫、深裤。|人物角度：可借鉴侧脸/反应覆盖；“母亲”身份来自文件名，不由外貌证实。|
|33|[reference_9af43142dd3cfbc2.webp](assets/reference_9af43142dd3cfbc2.webp)|卷发女子肖像＋黑T恤、宽松黑裤、运动鞋正背身。|人物状态：日常/街头服装状态；与56、60完全相同。|
|34|[char_boy_jersey.webp](assets/char_boy_jersey.webp)|眼镜男孩肖像＋蓝青渐变球衣、黑裤正背身，背部Nerdy23。|人物状态：商品与人物上身结合；和72独立衣服图可能细节不同，需要明确优先级。|
|35|[jersey_nerdy23_final.webp](assets/jersey_nerdy23_final.webp)|穿Nerdy23球衣的人背对镜头走廊中，周围有其他学生。|剧情场景图：这是人物进入场景后的构图样例，不是纯服装平铺图；文件名final不代表视频成片或验收。|
|36|[outfit_dancer_battle.webp](assets/outfit_dancer_battle.webp)|白红蓝印花长袖上衣与绿长裤正背平铺/悬挂展示。|服装：把衣服从人物分离，便于保护花纹和版型；不提供身体与人物身份。|
|37|[char_dancer_father.webp](assets/char_dancer_father.webp)|深色西装年长男子全身、正面及侧面肖像拼板。|人物角度：多角度脸部覆盖；“父亲”仅是文件角色标签。|
|38|[loc_classroom.webp](assets/loc_classroom.webp)|教室内课桌椅、讲台白板、窗和储物柜。|场景：可见空间/光线；座位关联和人物身份需补文字。|
|39|[reference_6b455a4423744e0a.webp](assets/reference_6b455a4423744e0a.webp)|戴绿帽年长男子肖像＋黑灰条纹上衣、绿裤正背身。|人物状态：角色候选/配角造型；匿名文件未说明其剧情职责。|
|40|[goalkeeper_casting_03.webp](assets/goalkeeper_casting_03.webp)|年轻男子帽子肖像，白衬衫、棕马甲、深裤正背身。|选角候选：与25/43同类造型比较，可分离身份选择与造型选择。|
|41|[loc_dining_room.webp](assets/loc_dining_room.webp)|暗暖餐厅，餐桌、吊灯、窗与墙面家具。|场景：有光源方向和用餐空间；不能由此得出与21走廊的准确连接。|
|42|[reference_f74334036e9a448a.webp](assets/reference_f74334036e9a448a.webp)|灰居家服卷发女子肖像及正背身，与17视觉接近。|人物状态：分辨率更高但像素不完全相同；需要版本权威，不默认同时喂入。|
|43|[goalkeeper_casting_02.webp](assets/goalkeeper_casting_02.webp)|黑帽年轻男子肖像，白衬衫、棕马甲、黑裤正背身。|选角候选：和25/40明显有脸型差异；候选可保留供比较，不能混合成一个人。|
|44|[prop_ball.webp](assets/prop_ball.webp)|白足球、黑C形logo、蓝黑线条及轻度磨损纹理。|道具：球的形状、图案与表面独立锁定；不能由磨损推断运动过程。|
|45|[loc_clinic.webp](assets/loc_clinic.webp)|冷暗诊疗房，床、凳子、窗帘及墙上蓝色医学影像样图。|场景：诊疗空间氛围；图不说明诊断或治疗效果。|
|46|[loc_dance_battle.webp](assets/loc_dance_battle.webp)|圆形舞池与四周密集观众，顶灯偏青。|场景：群体位置与表演范围清楚；观众不是逐人身份资产，也未证明运动中不会增人。|
|47|[outfit_match1.webp](assets/outfit_match1.webp)|荧绿球衣短裤球袜正背，1号、PEDRINHO、胸徽与黄色队长袖标。|服装：单独保护文字、拼接、配色、袖标位置；若只改颜色不能顺便改款。|
|48|[ref_tunnel_blocking.webp](assets/ref_tunnel_blocking.webp)|简化房间透视中，黄色火柴人在画面左、蓝色在右。|站位草图：只足以表达两人位置关系；没有姓名图例、方向箭头、尺寸、镜头运动或运动过程。|
|49|[loc_match.webp](assets/loc_match.webp)|夜间大型足球场看台视角，前景有观众肩背。|场景：环境/情绪镜头可参考；不是场上守门员的具体扑救机位。|
|50|[reference_710bb5c033f80b01.webp](assets/reference_710bb5c033f80b01.webp)|荧绿比赛服人物板，右膝带灰护具；24/53比赛服人物板没有护具。|人物状态：这不是仅分辨率或压缩差异，而是有/无护具的剧情状态；结合教程可推断50对应更衣室状态，但正式别名仍需绑定表。|
|51|[char_coach.webp](assets/char_coach.webp)|短发成年男子肖像与蓝绿运动套装正背身。|人物状态：教练角色名来自文件；可借鉴统一服装视图，不推断其性格或行为。|
|52|[reference_6cc5a492abad8c1f.webp](assets/reference_6cc5a492abad8c1f.webp)|灰白厚底运动鞋四格，左右内外标注。|鞋履：与27是不同鞋款，不能混为同一双；必须说明鞋引用的优先级。|
|53|[char_goalkeeper_match.webp](assets/char_goalkeeper_match.webp)|与24比赛服人物板完全相同。|人物状态：SHA和解码像素相同，保持别名而不是重复资产。|
|54|[char_dance_judge.webp](assets/char_dance_judge.webp)|男子正面与侧面近景＋黑外套、白内搭、酒红裤全身。|人物角度：有耳饰与配件，脸和服装分工；裁判身份仅由文件名。|
|55|[char_dance_opponent.webp](assets/char_dance_opponent.webp)|红胡须男子、米色帽子和宽松米色印花套装的三种角度。|人物角度：可借鉴独特外形识别点；“对手”并非外貌可以证实。|
|56|[reference_43a53952a642f35e.webp](assets/reference_43a53952a642f35e.webp)|与33黑T恤街头服女子人物板完全相同。|人物状态：SHA和解码像素相同。|
|57|[reference_6a5bfb293b5a2c7a.webp](assets/reference_6a5bfb293b5a2c7a.webp)|盘发女子肖像＋棕色舞蹈裙、舞鞋正背身。|人物状态：芭蕾服装状态；不能从静止造型判断芭蕾动作或身法正确。|
|58|[char_teammates.webp](assets/char_teammates.webp)|四位年轻男性并排，蓝青球衣、黑裤，姿势不同。|群体人物：小组外形、服装统一；各人的声音和反应仍需分别指派。|
|59|[char_dancer_ballet.webp](assets/char_dancer_ballet.webp)|与57舞蹈裙女子人物板完全相同。|人物状态：SHA和解码像素相同。|
|60|[char_dancer_street.webp](assets/char_dancer_street.webp)|与33黑T恤街头服女子人物板完全相同。|人物状态：SHA和解码像素相同。|
|61|[loc_goalkeeper_changing_room.webp](assets/loc_goalkeeper_changing_room.webp)|更衣室储物格内排列青色球衣，中间有绿色1号。|场景：衣服/号码排列是空间资产信息；与23队伍人数不能不核对就一一对应。|
|62|[char_goalkeeper_casual.webp](assets/char_goalkeeper_casual.webp)|卷发男子肖像＋蓝衬衫、灰T恤、卡其裤正背身。|人物状态：休闲造型状态；与居家、训练和比赛服分别绑定。|
|63|[prop_knee_brace.webp](assets/prop_knee_brace.webp)|灰色针织护膝的两个角度，膝部环形加强区域。|道具：结构、开口、纹理单独显示；不提供穿在哪条腿及医疗功效证据。|
|64|[char_schoolboy_everyday.webp](assets/char_schoolboy_everyday.webp)|眼镜男孩肖像＋灰卫衣、蓝牛仔裤正背身。|人物状态：与连帽衫和球衣版本分开，保留同一角色识别点。|
|65|[reference_126345931fd700ae.webp](assets/reference_126345931fd700ae.webp)|深色西装年长男子全身和多脸角度，与37近似。|人物角度：不是完全相同文件；需判断是否压缩/改图版本，不能擅删。|
|66|[loc_goalkeeper_tunnel.webp](assets/loc_goalkeeper_tunnel.webp)|从球场通道看向日间看台，墙砖、灯、栏杆、坡道清晰。|场景：出入口方向可参考；只有一张视图，不代表所有机位几何已知。|
|67|[char_gk_main1.webp](assets/char_gk_main1.webp)|灰帽卷发男子肖像＋米白衬衫、棕马甲、深裤正背身。|人物状态：与选角候选的角色造型有关，但是否最终选角只能从采用记录判断。|
|68|[loc_pitch_twilight_fable.webp](assets/loc_pitch_twilight_fable.webp)|紫蓝暮色下足球场、黄色看台及跑道。|场景：气氛版本；与5清晨命名、26蓝调版本不能无条件混用。|
|69|[logo_exploration.webp](assets/logo_exploration.webp)|白色宽圆角开放轮廓标志，右侧留口，黑底。|标志：探索版本，与9/70不同；不能根据序号推断最终使用者。|
|70|[logo_c.webp](assets/logo_c.webp)|黑底白色横向C形单轮廓标志。|标志：独立标志参考；图形一致性需跨衣服、鞋、球核对，不能只看都有C就算一致。|
|71|[loc_home.webp](assets/loc_home.webp)|旧式居家客厅、沙发与桌子，拱门通向厨房，右侧门外日光。|场景：可见连接关系比单独房间命名更可靠；未见区域仍不要编造。|
|72|[outfit_nerdy23.webp](assets/outfit_nerdy23.webp)|蓝青渐变短袖球衣正背，白色肩袖、背部Nerdy23与C形标志。|服装：纯衣服参考可锁剪裁、渐变、文字位置；与34/35分别是人物板和场景图，职责不同。|

## 联系表

- [联系表 1](contact-01.jpg)
- [联系表 2](contact-02.jpg)
- [联系表 3](contact-03.jpg)
- [联系表 4](contact-04.jpg)
- [联系表 5](contact-05.jpg)
- [联系表 6](contact-06.jpg)
