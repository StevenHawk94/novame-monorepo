import {countTouchEvent,createTouchCounter,rubTouchPoints,type TouchClip,type LiveTouchBeat} from '@novame/domain';

// Approved workbook burrow-love-flavors.xlsx, 结果文案 rows 6–70.
const flavors:Record<string,readonly [string,string]>={
 "R/R": ["Soft Place to Land", "Your love feels like finally getting home and seeing your favorite person on the couch. Suddenly, the rest of the day can wait."],
 "T/T": ["Crush Fizz", "You’ve got that still-crushing-on-them kind of love. Their name lights up your phone and suddenly you’re smiling in public."],
 "S/S": ["Full Heart, No Space", "You love in the “come here, I missed you” kind of way. Even when you saw them yesterday. Especially then."],
 "B/B": ["Little Menace, Big Heart", "You love like someone who knows exactly how to make them break a straight face. Getting that laugh feels like getting a little kiss."],
 "RT/R": ["Honey Hush", "You’re happiest doing absolutely nothing together. Then they look over, catch you smiling, and there goes your cool."],
 "RT/RT": ["Butterflies in Pajamas", "They give you butterflies and make you feel at home. You can flirt shamelessly in your oldest pajamas and somehow that makes it better."],
 "RT/T": ["Soft Flirt", "You still get a little giddy about them. The sweetest part is knowing they can see right through you."],
 "RS/R": ["Warm Milk & Honey", "Your love says, “Take your time. I’m right here.” Some days, that’s exactly what makes them want to lean in closer."],
 "RS/RS": ["Marshmallow Heart", "You want to hold them close and let them exhale. Your favorite kind of plan is the one where neither of you has to leave yet."],
 "RS/S": ["Honey, Stay", "You miss them in the little in-between moments, like when the good part of a song comes on and you wish they were there to hear it."],
 "RB/R": ["Cozy with a Wink", "You make it easy for them to let their guard down. Once they’re comfy, you’re absolutely going to make them laugh."],
 "RB/RB": ["Soft Chaos", "With you, they can be a little weird and a lot loved. An oddly specific joke and a quiet night in can be the same love language."],
 "RB/B": ["Sugar Rush, Soft Landing", "You like getting them laughing until they lose their train of thought. And when the room goes quiet again, you’re just as happy to be there."],
 "TS/T": ["Crush with a Side of Clingy", "You start off flirty and end up wishing they’d scoot closer. Subtle for about six seconds, adorable the whole time."],
 "TS/TS": ["Heart Eyes, Open Arms", "They make you grin like it’s the first date and reach for them like it’s the hundredth. You’re into them in both ways at once."],
 "TS/S": ["Extra Sweet, Extra Close", "You could flirt with them all day, but the best part is when they’re finally within hugging distance."],
 "TB/T": ["Wink & Fizz", "You flirt by making them laugh just a little harder than they meant to. The second they flirt back, you’re delighted."],
 "TB/TB": ["Inside Joke Fizz", "Half your flirting would make zero sense to anyone else. Somehow one look across the room is enough for both of you to get the joke."],
 "TB/B": ["Sweet Trouble", "You love catching them off guard with something ridiculous. Getting them to blush right after they roll their eyes is a bonus."],
 "SB/S": ["Big Hug, Bad Influence", "You’ll happily be a terrible influence on their bedtime if it means five more minutes together. The “goodnight” part always takes a few tries."],
 "SB/SB": ["Sweetly Unhinged", "Your love has a little plot twist energy. One second you’re making them laugh, and the next you want them close enough to hear your heartbeat."],
 "SB/B": ["Chaos with a Crush", "You keep things delightfully unpredictable, right up until you say something so sweet they forget what they were laughing about."],
 "RTS/R": ["Sunday Morning Sugar", "You love like a slow morning with nowhere to be. Even after all that time together, a sleepy smile from them can still get you."],
 "RTS/T": ["Still Got Butterflies", "An ordinary day gets a little brighter the second they show up. You still have a crush on the person you’re already this close to."],
 "RTS/S": ["Stay a Little Longer", "You want the hug to last past the point where it was technically over. There’s probably one more thing you wanted to tell them, anyway."],
 "RTS/RT": ["Blush Blanket", "Around them, you can be fully comfy and still get a little shy. Somehow you’re settled in and catching feelings all over again."],
 "RTS/RS": ["Honeyed Heart", "You’re the kind of sweet that wants to know how their day really went, then pull them closer while they tell you."],
 "RTS/TS": ["Crush Overflow", "You flirt like you just met and miss them like they’ve been gone for a week. They probably only went to get snacks."],
 "RTS/RTS": ["Strawberry Soft Serve", "A little blush, a little comfort, and a very real wish to be together. You make being loved feel easy and being wanted feel exciting."],
 "RTB/R": ["Vanilla with a Plot Twist", "You make the quiet moments feel good, too. A tiny joke out of nowhere just makes the silence afterward feel even more like yours."],
 "RTB/T": ["Flirty Pop Rocks", "You can turn “how was your day?” into a conversation that somehow ends with both of you blushing. There’s always a little spark when you talk."],
 "RTB/B": ["Golden Retriever Chaos", "You bring the kind of joy that makes a boring Tuesday worth retelling. They probably have a screenshot of something you said that still makes them laugh."],
 "RTB/RT": ["Low-Key, High-Key Cute", "You could spend hours together doing your own things. Then your eyes meet and suddenly you’re both smiling at absolutely nothing."],
 "RTB/RB": ["Pillow Talk, Plot Twist", "You give them a soft place to land and an excellent reason to stay up laughing. Being ridiculous together feels surprisingly intimate."],
 "RTB/TB": ["Certified Crush Behavior", "You keep finding excuses to make them smile. Even your silliest little bits have a tell. You’re always looking to see if they laughed."],
 "RTB/RTB": ["Sweet Static", "Your chemistry lives in the little stuff. A lingering look, a dumb joke, and a quiet moment where you both know you’re exactly where you want to be."],
 "RSB/R": ["Safe & Silly", "You make it easy for them to show up tired, weird, or a little out of it. Whatever mood they arrive in, there’s room for them beside you."],
 "RSB/S": ["The Hug Wins", "You can laugh with them about almost anything, and you still get a little sentimental when it’s time to say goodbye."],
 "RSB/B": ["Lovable Chaos", "You bring the ridiculous story, the out-of-pocket joke, and the very real affection underneath it all. Being adored by you sounds like a lot of laughing."],
 "RSB/RS": ["Come Home to Me", "You want them to feel held in the ways that count. The space beside you is theirs whether they’ve got a whole story to tell or just want to sit."],
 "RSB/RB": ["Cuddle Gremlin", "You can be their favorite little nuisance and their favorite person to sit beside. Sometimes both in the same minute."],
 "RSB/SB": ["Wild About You", "Your love goes from “this is so unserious” to “I’m genuinely so lucky I get to love you” with absolutely zero transition."],
 "RSB/RSB": ["Warm Heart, Weird Little World", "You’re building the kind of love where they can laugh too loud, have a weird day, and still know there’s a spot saved for them right next to you."],
 "TSB/T": ["Crush on Main", "If they’re in the room, your face usually gives you away. You look at them like you’ve just spotted the best part of the party."],
 "TSB/S": ["Big Feelings, Cute About It", "You feel a lot, and it shows in the sweetest ways. One tiny reminder of them can make you want to cut the whole day short and go see them."],
 "TSB/B": ["Plot Twist Crush", "You love making them laugh and then dropping a compliment so sincere they have to look away for a second. You enjoy both reactions equally."],
 "TSB/TS": ["Down Bad, Sweetly", "You’re still thrilled when they flirt back, even though you’re already together. Some things stay exciting precisely because it’s them."],
 "TSB/TB": ["A Little Extra, Just for You", "You’ll commit to a joke, a dramatic entrance, or a whole fake rivalry just to see them grin. You’re flirting. You’re also having a great time."],
 "TSB/SB": ["Loud Laughs, Long Goodbyes", "You can spend the whole night making each other laugh and still be the person who says “wait, one more hug” at the door."],
 "TSB/TSB": ["Full Crush Energy", "You want them blushing, laughing, and sitting a little closer. Preferably all three before either of you remembers what you were talking about."],
 "RTSB/R": ["Slow Melt", "Your love feels like the part of the night when everyone else goes home and you finally get a little time together. The quieter it gets, the more you want to stay."],
 "RTSB/T": ["Crush Confetti", "You’re still a little dazzled by them. They can tell you the most ordinary thing about their day and catch you looking at them like that."],
 "RTSB/S": ["Come Closer Crush", "You love all the little versions of them, but especially the one you get when it’s just the two of you and they’re close enough to lean into you."],
 "RTSB/B": ["Sugar-Coated Chaos", "You’re the reason a five-minute story turns into an hour of laughing. The secret is how much you love hearing their version of what happened."],
 "RTSB/RT": ["Soft Spark", "You’ve reached the comfy part and somehow kept the crush. A shared blanket and one good look still do plenty for you."],
 "RTSB/RS": ["Home, Extra Warm", "You love being the person they can come back to after a long day. You’d happily hear the whole messy story with their head on your shoulder."],
 "RTSB/RB": ["Cozy Mischief", "Your favorite person is also your favorite person to be weird with. You can share a long silence or one deeply stupid joke and feel just as close."],
 "RTSB/TS": ["Blush First, Hug Later", "They still make you a little nervous in the fun way. Then you get close and remember how easy it is to be yourself with them."],
 "RTSB/TB": ["Wink Wink, Nudge Nudge", "You share the kind of look that can start an entire side conversation across a crowded room. Everyone else can have their own jokes. This one’s yours."],
 "RTSB/SB": ["Fireworks & Forehead Kisses", "Your love likes a little drama and a lot of closeness. You’ll get them laughing until they tear up, then brush the hair out of their face like it’s the sweetest moment of your day."],
 "RTSB/RTS": ["Sweet on You, Still", "They’re the person you feel most like yourself around, and the person whose hand you still get a little excited to hold. Lucky you."],
 "RTSB/RTB": ["Comfort Crush with Sprinkles", "You could spend the night trading dumb jokes or just sitting shoulder to shoulder. Either way, you’ll probably catch yourself thinking how cute they are."],
 "RTSB/RSB": ["Soft Heart, Loud Laugh", "They get your quiet care, your very big hugs, and the laugh you only do around people you fully trust. That last one might be the sweetest."],
 "RTSB/TSB": ["Rom-Com Brain", "Somewhere between the teasing and the flirting, you’re already thinking about the next time you’ll see them. Very main character of you."],
 "RTSB/RTSB": ["The Whole Sundae", "You want to make them laugh, make them blush, hold them close, and hear how their day went. In whatever order gets you a little more time together."],
};

export function plushieLoveFlavor(clip:TouchClip|null){
 if(!clip||clip.version<4)return null;
 const counter=createTouchCounter(clip.version);
 for(const e of clip.events)countTouchEvent(counter,e);
 const points={R:rubTouchPoints(counter.rubMs),T:counter.tap,S:counter.squeeze,B:counter.bonk};
 return loveFlavorForPoints(points);
}

export function liveTouchLoveFlavor(beats:readonly LiveTouchBeat[]){
 const points={R:0,T:0,S:0,B:0};
 for(const [,action,,ms] of beats){
  if(action===1)points.R+=ms;else if(action===0)points.T++;else if(action===2)points.S++;else points.B++;
 }
 points.R=rubTouchPoints(points.R);
 return loveFlavorForPoints(points);
}

export function liveTouchLoveFlavorFromTotals(totals:readonly number[]){
 const [rub=0,T=0,S=0,B=0]=totals;
 return loveFlavorForPoints({R:rubTouchPoints(rub),T,S,B});
}

function loveFlavorForPoints(points:{R:number;T:number;S:number;B:number}){
 const actions=['R','T','S','B'] as const;
 const values=actions.map(key=>points[key]),total=values.reduce((sum,n)=>sum+n,0),max=Math.max(...values);
 if(!total)return null;
 const used=actions.filter(key=>points[key]>0),leading=used.filter(key=>25*(max-points[key])<=2*total);
 return flavors[used.join('')+'/'+leading.join('')]??null;
}
