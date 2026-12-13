-- Ordered workbook groups. A cursor belongs to one pairing incarnation and track.
begin;
set local lock_timeout='5s';

create table public.date_ideas_tracks (
  pair_low uuid references public.profiles(id) on delete cascade,
  pair_high uuid references public.profiles(id) on delete cascade,
  pair_version text not null,
  mode text not null check(mode in ('often','ldr')),
  revision integer not null default 1,
  next_often smallint not null default 1 check(next_often between 1 and 100),
  next_ldr smallint not null default 1 check(next_ldr between 1 and 100),
  primary key(pair_low,pair_high,pair_version)
);
create table public.date_ideas_group_cards (
  mode text not null check(mode in ('often','ldr')),
  group_no smallint not null check(group_no between 1 and 100),
  position smallint not null check(position between 1 and 3),
  body text not null check(length(body) between 1 and 320),
  primary key(mode,group_no,position)
);
alter table public.date_ideas_tracks enable row level security;
alter table public.date_ideas_group_cards enable row level security;
revoke all on public.date_ideas_tracks,public.date_ideas_group_cards from public,anon,authenticated;

insert into public.date_ideas_group_cards(mode,group_no,position,body) values
  ('often',1,1,'Make quesadillas or grilled cheese together and add the weirdest topping you can find. Whoever picks the worst combo has to finish it.'),
  ('often',1,2,'Create a secret phrase or signal that means "I''m thinking of you" and use it whenever you''re apart today.'),
  ('often',1,3,'Go for a hike with one rule: whoever spots something weird first picks lunch. Bring snacks and a speaker.'),
  ('often',2,1,'Learn 10 sign language words together, like "love" and "pizza," and use only signs for one meal.'),
  ('often',2,2,'Make hot chocolate or tea, sit by the window while it rains, and each share your coziest childhood memory.'),
  ('often',2,3,'Do a free museum date: pick a free museum or gallery, split up for 10 minutes, then show each other your favorite piece.'),
  ('often',3,1,'Make 5 funny awards for each other, like "Most Likely to Steal Fries." Hand them out over dinner with a straight face.'),
  ('often',3,2,'Hold a kind annual review: each share three highlights of the year and one thing you want more of next year.'),
  ('often',3,3,'Make your own mystery deck of 20 words about your life together, then race to guess them in the fewest questions.'),
  ('often',4,1,'Hold an ugly-sweater fashion show at home. Each of you thrifts or builds the worst outfit for $10 and you vote on the winner.'),
  ('often',4,2,'Learn how to say "I love you" in a language you both want to visit one day, and say it at breakfast.'),
  ('often',4,3,'Make your own M.A.S.H. date deck with 4 columns of ideas, then pull one card from each to design the evening.'),
  ('often',5,1,'Play "Would you rather" with ridiculous options, like one horse-sized duck or 100 duck-sized horses, and defend your choice.'),
  ('often',5,2,'Watch your partner''s all-time favorite movie together and let them pause it to explain their favorite scene without spoiling.'),
  ('often',5,3,'Create a mini sign dictionary with photos of the signs you''ve learned together.'),
  ('often',6,1,'Swap $5 gifts bought in 10 minutes. The gift must be ridiculous but secretly useful. Present it like a luxury product.'),
  ('often',6,2,'Walk to a nearby park at golden hour and sit on the same bench for 15 minutes, just talking about nothing and everything.'),
  ('often',6,3,'Give each other a silly hairstyle with whatever you have, take a photo, and rate the results from 1 to 10.'),
  ('often',7,1,'Interview each other for the job of "Best Partner Ever." Ask three ridiculous questions, then hire or reject on the spot.'),
  ('often',7,2,'Play a cooperative board game instead of competing. Afterward, share what you each appreciated about the other''s strategy.'),
  ('often',7,3,'Rent bikes or scooters and cruise your city for an hour. Take a photo at each cool spot you pass.'),
  ('often',8,1,'Do a blind taste test: take turns feeding each other 5 mystery snacks and guess what they are. Wrong guesses get a silly penalty.'),
  ('often',8,2,'Cook your partner''s childhood comfort food together, and let them tell the story behind it while you stir.'),
  ('often',8,3,'Pick a random Netflix show neither of you has seen and watch two episodes. Decide at the end if it''s a keeper or a hard pass.'),
  ('often',9,1,'Hold a mini bake-off with a mystery ingredient. Judge each other''s cookies like Great British Bake Off judges.'),
  ('often',9,2,'Run a cozy night: face masks, fuzzy socks, and tea. Take turns telling each other your best moment from the last month.'),
  ('often',9,3,'Pick a game neither of you has played, like a puzzle or building game, and build a small world together.'),
  ('often',10,1,'Learn how to say "I love you" in 5 languages and use a different one each hour. Whoever guesses the language first wins.'),
  ('often',10,2,'Go through your camera roll together and each pick the photo that makes you smile most. Share what you remember about that day.'),
  ('often',10,3,'Recreate a movie scene you both love using what''s at home. Film it on your phone and watch it back together.'),
  ('often',11,1,'Speak only in movie-trailer voice, pirate talk, or fake accents for a whole dinner. Whoever breaks character first loses.'),
  ('often',11,2,'Play yes/no questions where the secret word must be a memory from your relationship. See how fast the other can guess it.'),
  ('often',11,3,'Take a spontaneous road trip with no destination: take turns choosing every turn. See where you end up and grab a snack there.'),
  ('often',12,1,'Paint each other with your non-dominant hand, then give your masterpieces dramatic titles and display them on the fridge.'),
  ('often',12,2,'Drive to a spot with a view, bring snacks, and watch the sunset in the car with the windows down. Say one thing you''re grateful for.'),
  ('often',12,3,'Hold a living room concert: pick one song each, perform it with a hairbrush microphone, and record the encore.'),
  ('often',13,1,'After a tiff, hold a peace-treaty snack summit. Each bring a favorite snack and sign a ridiculous treaty together.'),
  ('often',13,2,'Play "Would you rather" with deep options, like knowing every secret about me or never worrying again, and explain each answer.'),
  ('often',13,3,'Make a mini soundtrack of your relationship with 5 songs for key moments. Share why each one belongs where it does.'),
  ('often',14,1,'Invent a secret handshake with at least 7 moves and perform it in public as seriously as you can.'),
  ('often',14,2,'Cook a dish from the place of your first date, or one that reminds you of a meaningful meal together.'),
  ('often',14,3,'Go to a drive-in or open-air movie and bring blankets and snacks. Rate the film out of five popcorn buckets.'),
  ('often',15,1,'Go to the nearest park and race on the swings or slide. Take a slow-motion video of each other''s best run.'),
  ('often',15,2,'Pick up your partner''s favorite snack or drink on the way home and hand it over with no explanation, just a smile and a hug.'),
  ('often',15,3,'Take a beginner lesson on guitar, ukulele, or piano from YouTube and try to play one song together by the end of the night.'),
  ('often',16,1,'Walk into a thrift store, pick the funniest outfit for each other, and do a runway walk down the aisle. No laughing allowed.'),
  ('often',16,2,'Take a short walk in light rain or snow and talk about a time you felt happiest in this kind of weather.'),
  ('often',16,3,'Follow a YouTube cooking tutorial together to make something you''ve never tried, like sushi, dumplings, or tiramisu.'),
  ('often',17,1,'Take one hair from a brush and rate it like a wine sommelier: body, shine, and "notes of morning chaos." Go full snob.'),
  ('often',17,2,'Take an evening stroll through a neighborhood you love and point out your dream house to each other. Pick one detail you''d steal.'),
  ('often',17,3,'Grill or cook dinner on a balcony or in a park. Switch roles halfway and fight for the best plating award.'),
  ('often',18,1,'Play tourist in your own city. Visit one landmark and take the most exaggerated tourist photos you can.'),
  ('often',18,2,'Pick a $5 gift that says "I notice the little things about you." Explain what it means when you hand it over.'),
  ('often',18,3,'Set a 5-minute timer and each draw a house, a pet, and a tree. Compare drawings and invent the story of who lives there.'),
  ('often',19,1,'Go head to head on a skee-ball machine at the arcade. Loser has to carry the winner''s ridiculous prize all night like it''s a baby.'),
  ('often',19,2,'Draw each other''s favorite memory of the two of you in 60 seconds and guess which memory your partner drew.'),
  ('often',19,3,'Each draw the same prompt, like "a house," without peeking, then hold up your drawings together and compare.'),
  ('often',20,1,'Throw a throwback day: dress like your middle-school selves and recreate your most embarrassing hairstyle. Take a photo.'),
  ('often',20,2,'Pick a photo of your partner that you love, set it as your lock screen, and tell them why you chose it.'),
  ('often',20,3,'Create a shared "Us" folder with posts, memes, and videos that remind you of each other.'),
  ('often',21,1,'Swap one chore for a day and rate each other''s performance like a reality show judge.'),
  ('often',21,2,'Use M.A.S.H. to plan your future together: where you''ll live, pets, and a dream trip. Compare answers and laugh.'),
  ('often',21,3,'Paint a mug or plate for each other. Wait for it to dry, then use it at your next meal together.'),
  ('often',22,1,'Drop a pin on the weirdest-named place near you on Google Maps. Plan a fake date there and act it out at home.'),
  ('often',22,2,'Take turns photographing each other doing something ordinary, like reading or cooking, then say what you love about the photo.'),
  ('often',22,3,'Do a 10-minute workout from TikTok or YouTube together in your living room. Count each other''s reps and cheer loudly.'),
  ('often',23,1,'Have a stair-climbing race in your building or the nearest park. Whoever loses owes the other a piggyback ride for 20 steps.'),
  ('often',23,2,'Take a 20-minute walk without phones and take turns finishing "One thing I want more of with you is..." Don''t fix, just listen.'),
  ('often',23,3,'Make a set of 10 postcards with small kindness messages and leave one each time you go out.'),
  ('often',24,1,'Carve pumpkins as each other''s portraits, then pose them with matching expressions for a photo.'),
  ('often',24,2,'Lie down somewhere dark, look at the stars (or the ceiling), and each share a dream you''ve never told anyone about.'),
  ('often',24,3,'Go ice skating or roller skating together, even if you''ve never done it. Hold hands, fall dramatically, and laugh at each other.'),
  ('often',25,1,'Go for a walk and rate every dog you see out of 10, then argue about the winner. The loser buys the next coffee.'),
  ('often',25,2,'At the end of the day, each give the day a score and say one thing that would have made it a 10.'),
  ('often',25,3,'Cook a slow breakfast in bed with a playlist of your favorite songs. Feed each other the first bite of everything.'),
  ('often',26,1,'Have a lip-sync battle in the living room. Pick one song for each other to perform with full commitment. Film it, delete it later.'),
  ('often',26,2,'Have a picnic on the living room floor with candles and your favorite playlist. Share the best thing about this week.'),
  ('often',26,3,'Walk somewhere new and collect small treasures: a leaf, a ticket, a weird rock. Turn them into a mini scrapbook page together.'),
  ('often',27,1,'Count to 3 and say a random word at the same time. Keep going until you match. Fewest rounds wins.'),
  ('often',27,2,'Take turns giving each other a scalp massage or doing each other''s hair while you talk about what you''re looking forward to.'),
  ('often',27,3,'Make an "Us" bingo card with 16 squares of inside jokes and habits. Play it on your next outing and see who gets bingo first.'),
  ('often',28,1,'Rank your own relationship quirks tier-list style, from "adorable" to "we need to talk." Argue over the placements.'),
  ('often',28,2,'Read your favorite early texts or notes to each other in dramatic voices, then talk about how you felt back then.'),
  ('often',28,3,'Create a custom tea blend together from three ingredients and name it after your relationship.'),
  ('often',29,1,'Do an ice cream taste-off with 3 flavors each. Score on flavor, vibe, and "would I fight for this," then crown a champion.'),
  ('often',29,2,'Learn how to sign "I love you" and use it silently across the room today as a secret message.'),
  ('often',29,3,'Go to a plant shop and pick a plant for each other''s space. Name it together and decide who it will live with.'),
  ('often',30,1,'Have a picnic in a ridiculous place, like the back of your car or your hallway, and serve everything fancy.'),
  ('often',30,2,'Play the first song you ever danced to together, then dance to it again right there, in whatever you''re wearing.'),
  ('often',30,3,'Build a DIY brunch board with waffles, fruit, and toppings. Name your signature combos after each other.'),
  ('often',31,1,'Do a thank-you roast: thank each other for the most ridiculous little things, like always knowing where the snacks are.'),
  ('often',31,2,'Ask your partner to walk you through a typical morning and what it feels like, then do one thing to make it easier.'),
  ('often',31,3,'Pick a skateboard or scooter tutorial and try to learn one trick in an empty parking lot. Film the best fail.'),
  ('often',32,1,'Play Uno with a twist: every time you win a round, the loser has to give you a compliment in a ridiculous accent. First to 5 wins.'),
  ('often',32,2,'Sit in the car or on a bench for 10 minutes with no music. Ask "what''s been on your mind lately?" and just listen.'),
  ('often',32,3,'Learn the first 15 seconds of a TikTok dance together, then perform it in sync and keep your best take.'),
  ('often',33,1,'Walk into Home Depot and race to find the silliest tool for each other. Pose with them like a movie poster.'),
  ('often',33,2,'Interview each other like podcast hosts with 5 sincere questions you''ve never asked, like "what''s a fear you''ve outgrown?"'),
  ('often',33,3,'Take a sunrise walk to see the morning light, bring coffee, and take a selfie at your favorite spot along the way.'),
  ('often',34,1,'Give each other awards for your favorite quirks: loudest sneeze, best laugh, most dramatic sigh. Present them with a speech.'),
  ('often',34,2,'Describe your partner in 3 words each, then tell one short story that proves every word.'),
  ('often',34,3,'Make a time capsule together with letters, ticket stubs, and a photo. Seal it and pick a date to open it.'),
  ('often',35,1,'Hold a toast ceremony for tiny wins, like "finally cleaning the fridge," with fancy glasses and a dramatic speech.'),
  ('often',35,2,'Revisit the place of your first date. Order the same thing if you can, and each share one thing you didn''t say back then.'),
  ('often',35,3,'Visit a thrift store or flea market with a $10 budget each and find a funny gift for the other. Swap and unbox it in the parking lot.'),
  ('often',36,1,'Swap morning routines for a day: do your partner''s coffee order, playlist, and stretching. Rate each other''s imitation.'),
  ('often',36,2,'Play a cooperative mystery game or escape room app and celebrate every clue with a compliment.'),
  ('often',36,3,'Draw a quick caricature of each other that highlights your favorite feature. Frame the best one.'),
  ('often',37,1,'Hit a grocery store with a $15 budget each. Pick the weirdest snack you can find for your partner, then rate them in the parking lot.'),
  ('often',37,2,'Listen to your partner''s top 5 Spotify songs of the year with the lights low, and let them explain what each one means.'),
  ('often',37,3,'Race up the nearest staircase or hill three times and see who gets there first. Winner picks the playlist for the cool down.'),
  ('often',38,1,'Go outside in whatever weather it is and dance, sing, or walk like it''s a movie scene. Rate the drama.'),
  ('often',38,2,'Wander a neighborhood you''ve never explored and each pick a spot you''d want to return to together.'),
  ('often',38,3,'Go on a 30-minute bike ride or walk to a spot neither of you has been to. First one there picks the snack.'),
  ('often',39,1,'Watch a movie and play bingo with predictable clichés. First to a full card picks the next movie.'),
  ('often',39,2,'Make a two-person playlist on Spotify live: take turns adding songs for each moment you want to remember from this year.'),
  ('often',39,3,'Build something seasonal together: a snowman, a leaf crown, or a pumpkin face. Take a photo for your own little holiday card.'),
  ('often',40,1,'Rate everything you do today on a 10-point scale, like "toast: 7.5, couch lean: 9." Announce the scores out loud.'),
  ('often',40,2,'Pick one book to read together, a chapter a night. Pause at the end of each one and say what stuck with you.'),
  ('often',40,3,'Pick up your partner''s favorite drink and a tiny gift on the way home. Place it on their pillow or desk with no note.'),
  ('often',41,1,'Hold a mock debate on a silly topic, like "Is a hot dog a sandwich?" Draw sides at random and give a closing statement.'),
  ('often',41,2,'Put on a nostalgic childhood movie on Disney+ and snuggle up, pausing to share what you remember from that time.'),
  ('often',41,3,'Build a DIY sundae bar and invent a signature flavor combo for each other, named after something about your partner.'),
  ('often',42,1,'Do a cheapest-dish tour: try the cheapest item at 3 restaurants and give each one a dramatic review.'),
  ('often',42,2,'Sit on the couch and plan your dream trip on Google Maps and TikTok, picking one thing each that you must do there.'),
  ('often',42,3,'Take your partner to a place they''ve always mentioned wanting to go, even if it''s small, like a café or a trail.'),
  ('often',43,1,'Learn a dance tutorial together, like a wedding dance or a TikTok choreography. Perform the final version for your living room audience.'),
  ('often',43,2,'Go to the grocery store with no list, each pick one thing for dinner, and make something together out of it.'),
  ('often',43,3,'Pick the highest point near you, climb or drive up, and watch the city lights together while eating takeout.'),
  ('often',44,1,'Wake up for a sunrise with a thermos of cocoa. Rate it like a movie critic: "Cinematography: 9. Plot: slow."'),
  ('often',44,2,'Listen to the songs you loved at 15 and share the stories behind them. See which ones you both knew.'),
  ('often',44,3,'Spend an hour doing something with your hands together, like origami or a jigsaw, with all phones in another room.'),
  ('often',45,1,'Name your own constellation after an inside joke. Draw it, give it a legend, and "discover" it together on a clear night.'),
  ('often',45,2,'Plan a mini mystery date for your partner: tell them only what to wear and the time, and keep the rest a surprise.'),
  ('often',45,3,'Pick a trail or park you''ve never been to and explore it. Whoever finds the weirdest thing first gets to pick dinner.'),
  ('often',46,1,'Hold a mock annual review with awards, bonuses paid in snacks, and "areas for improvement" in silly categories.'),
  ('often',46,2,'Pick a love song and sing it to each other badly on purpose. End with one line you''d actually say to them.'),
  ('often',46,3,'Invent a signature dish together using whatever''s in the fridge. Name it after an inside joke and add it to your "house menu."'),
  ('often',47,1,'Set a 5-minute timer and build the tallest tower from household items. The loser gives the winner a victory speech.'),
  ('often',47,2,'Take an hour with no phones and just sit together, taking turns asking one question at a time.'),
  ('often',47,3,'Go to IKEA and test every sofa, then each pick the one you''d put in your dream apartment. Split a Swedish meatball plate after.'),
  ('often',48,1,'Play date-night M.A.S.H. with a twist: add worst-case options like "dessert is only vegetables" and follow the result.'),
  ('often',48,2,'Pick a spot in your home and make it "our corner" with a lamp, a blanket, and one thing you both love.'),
  ('often',48,3,'Play pickleball, badminton, or catch in a park for 30 minutes and keep score. The loser buys the post-game drinks.'),
  ('often',49,1,'Take your most dramatic selfies in a store mirror, strike a pose like a perfume ad, and let your partner direct you like a photographer.'),
  ('often',49,2,'Sit at a café with no phones and people-watch. Each pick a stranger, guess their story, then tell each other why you picked them.'),
  ('often',49,3,'Try a beginner yoga video on YouTube side by side on your living room floor. Hold every pose for 10 seconds and rate each other''s wobbles.'),
  ('often',50,1,'Hold a duet karaoke night where you must perform a song from the other''s playlist with full choreography.'),
  ('often',50,2,'Go to a farmers market or grocery store and each pick one ingredient that reminds you of the other, then cook with them together.'),
  ('often',50,3,'Go to a playground at night, race down the slide, and swing as high as you can. Reward yourselves with ice cream.'),
  ('often',51,1,'Make pancakes shaped like each other''s faces. Vote on whose looks more like a potato, and the loser flips the next batch.'),
  ('often',51,2,'Make hot chocolate with extra marshmallows and sit on the floor under a blanket, facing each other. Take turns sharing a favorite memory.'),
  ('often',51,3,'Draw each other''s face with your eyes closed, then compare the results and give them captions.'),
  ('often',52,1,'Have a 15-minute tidy-up race to clear one cluttered corner. Winner picks the playlist, loser makes the tea.'),
  ('often',52,2,'On a special date or anniversary, go to the place where you first met and each share the moment you''ll never forget from that day.'),
  ('often',52,3,'Learn to make something with your hands, like sushi, pasta, or candles, from a video together and rate your results.'),
  ('often',53,1,'Hum a famous song and let your partner guess it. The loser has to sing the next song in an opera voice.'),
  ('often',53,2,'Take a blanket outside and lie down to look at the stars or clouds for 20 minutes. Share one thing you want to do together.'),
  ('often',53,3,'Make a pillow fort, order takeout, and eat inside with a board game or movie. No leaving the fort until midnight.'),
  ('often',54,1,'Think of a word and let your partner guess with only yes/no questions. Fewest guesses wins; loser does a 10-second victory dance.'),
  ('often',54,2,'Give each other a 5-minute hand or shoulder massage while the receiver names one thing they appreciate about the giver.'),
  ('often',54,3,'Play frisbee, football, or soccer at a park with a silly handicap rule. Loser does 10 jumping jacks and a victory dance for the winner.'),
  ('often',55,1,'Play Fortnite or Mario Kart together and give each other ridiculous nicknames for the match. Loser buys snacks.'),
  ('often',55,2,'Have a picnic dinner on the floor with candles and your favorite takeout, and share one thing you''re grateful for.'),
  ('often',55,3,'Pick a claw machine prize for each other, name it, and keep it as your inside-joke mascot at home.'),
  ('often',56,1,'Make a 3-clue mini treasure hunt for your partner around the house, with a silly prize at the end. Switch roles after.'),
  ('often',56,2,'Deliver the evening news about your partner: three headlines about what they did well this week and why it mattered to you.'),
  ('often',56,3,'Decorate one tree, door, or shelf together with only handmade ornaments. Each make three that represent your year.'),
  ('often',57,1,'Go through a drive-thru and order in a ridiculous accent. Whoever keeps character the longest wins a free fry from the other.'),
  ('often',57,2,'On a hard week, ask "what would feel good right now?" and do exactly one thing from the answer together.'),
  ('often',57,3,'Walk to a bookstore or record shop, pick one book or album for each other without peeking, and enjoy it together on a bench.'),
  ('often',58,1,'Create a mini museum of objects from your relationship, like ticket stubs and receipts, with dramatic exhibit labels.'),
  ('often',58,2,'Lie on the floor together and listen to a full album on Spotify with the lights off. No talking until the last song.'),
  ('often',58,3,'Build a DIY escape room with 3 puzzles for your partner using what you have at home. Time them.'),
  ('often',59,1,'Pick a random town within an hour''s drive on a map app. Go with zero plan and find the weirdest local spot.'),
  ('often',59,2,'Share your love language results and each name three small things the other could do this week to make you feel loved.'),
  ('often',59,3,'Design a newspaper front page about your relationship, with headlines, a fake weather report, and a horoscope for both of you.'),
  ('often',60,1,'Cook dinner with one rule: you can only use your non-dominant hand. Rate each other''s plating like a cooking show judge.'),
  ('often',60,2,'Drive or walk around and play someday we''ll live here: point out places you''d want to live and why.'),
  ('often',60,3,'Take turns teaching each other a move, like a TikTok dance, a yoga pose, or a workout. Rate your teacher''s skills.'),
  ('often',61,1,'Recreate an old photo of the two of you, same pose and outfit if you can. Compare the two and rate how much you''ve changed.'),
  ('often',61,2,'Watch the sunset together without phones and each share one thing from today you want to remember.'),
  ('often',61,3,'Design your own board game about your relationship, with squares like "first date" and "fight over dishes." Play it after.'),
  ('often',62,1,'Guess what the other thought on the day you first met, then reveal the truth. Score who was most wrong.'),
  ('often',62,2,'Hold hands on the couch and take turns saying "what I love about this moment" until neither of you has anything left.'),
  ('often',62,3,'Create a custom wallpaper together with a quote or inside joke and set it on both phones.'),
  ('often',63,1,'Do a phone-free hour with a basket for phones and a forfeit for anyone who grabs one. The loser tells an embarrassing story.'),
  ('often',63,2,'Make a vision board for the next year together with photos, quotes, and places. Share what each piece means to you.'),
  ('often',63,3,'Have a mini food crawl: pick 3 spots within walking distance and order one shared dish at each. Rate every stop out of 10.'),
  ('often',64,1,'Pick a country and have a themed night: cook one dish, learn three phrases, and speak only those phrases at dinner.'),
  ('often',64,2,'Share a dessert with two spoons and each tell the story of your favorite dessert memory from childhood.'),
  ('often',64,3,'Set up a living room movie theater: dim lights, popcorn, and a projector or laptop. Pick a double feature and vote on the order.'),
  ('often',65,1,'Do a Costco sample crawl: hit every sample station, rate each one out of 10, and split the winner for dinner.'),
  ('often',65,2,'Bundle up for a winter night walk with a thermos of something hot, and share your favorite winter memory.'),
  ('often',65,3,'Invent a secret code language of 10 words just for the two of you. Use it at dinner and see if anyone notices.'),
  ('often',66,1,'Play the floor is lava through your whole place. Time each other and rank your best parkour moves.'),
  ('often',66,2,'Build a blanket nest on the living room floor, put on a comfort movie, and cuddle through the whole thing with zero phone checks.'),
  ('often',66,3,'Bake cookies or brownies together with one secret ingredient each. Taste test blindfolded and guess the secrets.'),
  ('often',67,1,'Make a vision board of ridiculous dreams, like owning a llama farm, then add one real goal for each of you.'),
  ('often',67,2,'Cook or order dinner and take turns telling the best thing that happened this week, while the other asks only follow-up questions.'),
  ('often',67,3,'Make a small comfort kit together for tough days: favorite snacks, a playlist, a cozy blanket, and a note.'),
  ('often',68,1,'Design a coat of arms for your relationship with a ridiculous motto, like "Snacks Before Sense." Draw it and present it.'),
  ('often',68,2,'Each pick a song that was playing during an important moment, play it without explaining, and see if the other guesses the memory.'),
  ('often',68,3,'Make a surprise playlist with a song for each part of the day and play it in the car on a drive together.'),
  ('often',69,1,'Have a pillow-fort bedtime story hour: each invent a ridiculous story with the other''s name as the hero.'),
  ('often',69,2,'Look up the night sky from your first date and share what you remember about that evening.'),
  ('often',69,3,'Go to a karaoke night or sing in the car with the windows down. Take turns choosing songs and rate each other''s performance.'),
  ('often',70,1,'Pick a random recipe from a hat and cook it together without reading ahead. Rate the result and your teamwork out of 10.'),
  ('often',70,2,'Each make a 5-song playlist called "songs that remind me of us." Listen together and explain every pick.'),
  ('often',70,3,'Plan a themed picnic, like "Paris in the park," with a matching playlist, outfits, and snacks.'),
  ('often',71,1,'Race through a Target aisle: first to find the weirdest gift under $5 for the other wins. Reveal them at the checkout line.'),
  ('often',71,2,'Watch a nature documentary on Netflix with no phones, and each say one thing that made you feel small and happy.'),
  ('often',71,3,'Walk to a pool, beach, or lake and race each other in a swim or splash fight. Loser carries the towels.'),
  ('often',72,1,'Name every plant in your home after a famous couple or fictional duo. Give each one a dramatic introduction.'),
  ('often',72,2,'Go back to where you first met or first kissed. Bring a small gift that shows how things have changed since.'),
  ('often',72,3,'Do a one-hour photo walk where you each capture the same 5 things from your own angle. Compare shots over dinner.'),
  ('often',73,1,'Play a classic board game with a twist: the loser has to narrate the next three turns like a nature documentary.'),
  ('often',73,2,'Draw a crest with one symbol for each of you and one for what you value most together. Explain each choice.'),
  ('often',73,3,'Watch a live sports game or a concert stream together with snacks, banners, and team jerseys. Pick sides and trash talk lovingly.'),
  ('often',74,1,'Go to a café and each order a drink for the other without looking at the menu. Rate the results out of 10 and drink them anyway.'),
  ('often',74,2,'Pick a movie you''ve never seen from IMDb''s top 100, watch it together, and each give your honest rating afterward.'),
  ('often',74,3,'Play a round of cornhole or ladder toss at a park or backyard. Winner picks dessert and loser carries the gear.'),
  ('often',75,1,'Change your partner''s lock screen to the silliest photo you can find of them and see how long it takes them to notice.'),
  ('often',75,2,'Pack a picnic with one item each that represents a memory, and share the story behind each bite.'),
  ('often',75,3,'Make flashcards for 10 phrases in a language you both want to learn and quiz each other at dinner.'),
  ('often',76,1,'Pick the cheesiest rom-com on Netflix, watch the first 20 minutes, and yell your predictions at the screen. Closest to the plot wins.'),
  ('often',76,2,'Pick one plant to raise together. As you water it the first time, each say one wish for your relationship.'),
  ('often',76,3,'Make a simple scrapbook page together using ticket stubs, receipts, and photos from your last date. Stick it on the fridge.'),
  ('often',77,1,'Host a "Chopped" brunch: each get 3 mystery ingredients from the fridge and cook one dish. Judge each other''s plates.'),
  ('often',77,2,'Tell your partner the one feature you like best about them, like their hands, smile, or laugh, and explain why.'),
  ('often',77,3,'Learn a card trick or a magic trick from YouTube together and perform it for each other like a street magician.'),
  ('often',78,1,'Read a random page from any book out loud in your most dramatic movie-trailer voice. Vote on who gave the best performance.'),
  ('often',78,2,'Visit the spot where you had your first date or first kiss, take a photo, and each say one thing that''s different now.'),
  ('often',78,3,'Turn chores into a game: a cleaning playlist, a point system, and a prize for the winner.'),
  ('often',79,1,'Do a slow-motion sprint race down your street like a sports movie. Loser narrates the winner''s victory lap in an epic voice.'),
  ('often',79,2,'Make a toast to your partner with three specific things you admire. Clink glasses and let them respond.'),
  ('often',79,3,'Visit a farmers market or food truck lot, pick one thing each to try, and rate every bite out of 10 as you walk.'),
  ('often',80,1,'Play Mario Kart or Smash with a handicap: the loser of each race plays the next one with their non-dominant hand and narrates every move.'),
  ('often',80,2,'Pick one object that matters to you from the past year and tell the story behind it like a museum guide.'),
  ('often',80,3,'Make a custom Google Map of "our city" with pins for date spots, rated by both of you. Update it after each outing.'),
  ('often',81,1,'Hold a fancy tea tasting with fake British accents. Rate each tea out of five crumpets, pinkies up.'),
  ('often',81,2,'Make a 10-minute bedtime ritual together: dim the lights, no phones, and each share one thing you''re grateful for today.'),
  ('often',81,3,'Plan a surprise mini date for your partner using only $20: pick the place, the snack, and the activity. Keep them guessing until the end.'),
  ('often',82,1,'Report your day as breaking news in a dramatic anchor voice, with a live "field interview" of your partner.'),
  ('often',82,2,'Set a 5-minute timer where one of you talks without interruption about something on their mind, then switch. No fixing, just listening.'),
  ('often',82,3,'Build a blanket fort, grab snacks, and pick one movie each. Watch the first 20 minutes of both, then vote on which one wins the night.'),
  ('often',83,1,'Play mini golf or bowling with a silly handicap rule: the loser of each round picks the other player''s weird stance.'),
  ('often',83,2,'Pick one small thing you disagree on, then argue the other person''s side for 2 minutes. See what you learn.'),
  ('often',83,3,'Go for a night walk with flashlights or glow sticks and play tag in an empty field or park until you''re out of breath.'),
  ('often',84,1,'Take a walk and play "Who lives there?" Make up ridiculous backstories for every house, dog, and stranger you pass. Best story wins.'),
  ('often',84,2,'Do a 10-minute gentle stretch together before bed and each say one thing your body did well today.'),
  ('often',84,3,'Create a board for your dream home, with every room named after a memory.'),
  ('often',85,1,'Host a two-person murder mystery night at home: one writes clues, one solves. Dress as detectives and swap roles after.'),
  ('often',85,2,'Watch a foreign film with subtitles and afterward share which character reminded you of the other, and why.'),
  ('often',85,3,'Rank 10 silly topics, like best pizza topping, and see how many hot takes you agree on. Settle ties with rock-paper-scissors.'),
  ('often',86,1,'Have a low-energy night with blankets, comfort food, and zero expectations. Rank your favorite lazy things from 1 to 10.'),
  ('often',86,2,'Cook your partner''s favorite meal together while they teach you each step, then eat it slowly with no phones.'),
  ('often',86,3,'Make or order a star map of a night that mattered to you both and hang it where you''ll see it.'),
  ('often',87,1,'Paint each other''s portrait with whatever art supplies you have. Whoever looks worse in the final vote does the dishes tonight.'),
  ('often',87,2,'Slow dance in the kitchen to a song that reminds you of them, and whisper one thing you love about them before it ends.'),
  ('often',87,3,'Do a pizza night where you make your own dough, toppings, and a weird combo for each other. Vote on the best slice.'),
  ('often',88,1,'Do a one-minute impression of each other. The impressed partner scores it and names the one thing you nailed a little too well.'),
  ('often',88,2,'Do a slow Sunday morning: make pancakes, put on a playlist, and don''t check your phone until you''ve both finished breakfast.'),
  ('often',88,3,'Learn to tie a few cool knots or make a friendship bracelet from YouTube while you listen to a podcast together.'),
  ('often',89,1,'Dare each other to do a harmless public thing, like asking for "the strangest thing on the menu" with a straight face.'),
  ('often',89,2,'Watch your partner''s favorite childhood movie together, and let them pause it to explain why it mattered to them.'),
  ('often',89,3,'Try making latte art or a fancy coffee drink together with a YouTube tutorial. Rate your results and serve them to each other.'),
  ('often',90,1,'Film a 30-second movie trailer of your day together with dramatic narration. Pick the genre: thriller, rom-com, or disaster.'),
  ('often',90,2,'Take a day trip somewhere neither of you has been, and each take one photo of the moment you felt happiest.'),
  ('often',90,3,'Have a spa night at home: face masks, foot soaks, and a good playlist. Take turns doing each other''s skincare.'),
  ('often',91,1,'Take a love language quiz as if you''re the other person and guess their results. Winner picks dessert.'),
  ('often',91,2,'Close your eyes and let your partner lead you to a small surprise around the house. Say how it felt to trust them.'),
  ('often',91,3,'Take funny photo-booth-style pictures in a mall, a real photo booth, or your living room. Each pick the best and worst photo of the other.'),
  ('often',92,1,'Try a partner yoga pose challenge from a video. Hold each pose for ten seconds without laughing and score your wobbles.'),
  ('often',92,2,'Walk to your favorite coffee spot, order for each other, and share one thing you''d tell your past selves.'),
  ('often',92,3,'Create a comic strip of how you met, with stick figures and speech bubbles. Hang it on the fridge.'),
  ('often',93,1,'Stargaze from your roof, yard, or car and name fake constellations after your inside jokes. Best name wins.'),
  ('often',93,2,'Over coffee, take turns telling the story of the day you realized you were falling for each other. Compare how your versions differ.'),
  ('often',93,3,'Take a dance break in the living room every time a song ends. Choose a different song and style each round.'),
  ('often',94,1,'Do the Target challenge with a twist: each pick a gift for the other under $10 that represents an inside joke.'),
  ('often',94,2,'Make a short video of your favorite moments from the past year. Watch it together and say what stood out.'),
  ('often',94,3,'Make a "foodie map" of your favorite spots in the city together. Rate each one and add new ones over time.'),
  ('often',95,1,'Have a puddle-jumping contest on the next rainy day. Score each jump for style and splash size.'),
  ('often',95,2,'Take turns brushing or braiding each other''s hair while sharing one thing you''ve been worrying about lately.'),
  ('often',95,3,'Create a "good night" playlist of 8 slow songs together. Test it tonight and swap out any song that doesn''t fit.'),
  ('often',96,1,'Swap your favorite app feeds for 10 minutes and guess what the other has been watching lately. Reveal and laugh.'),
  ('often',96,2,'Brew a pot of tea and have a 20-minute conversation with no phones, starting with "one thing I''ve wanted to say but haven''t."'),
  ('often',96,3,'Play a classic board game or card game and set a silly stake, like the loser makes breakfast tomorrow. Keep a scoreboard.'),
  ('often',97,1,'Play "Name That Tune" with each other''s playlists: 10 seconds of a song, first to guess the song and its owner wins.'),
  ('often',97,2,'Tell each other what you noticed first on the day you met and when you realized you liked them.'),
  ('often',97,3,'Decorate cookies together with a theme, like "inside jokes" or "our year," and photograph your creations.'),
  ('often',98,1,'Play drawing telephone: draw a word, hand it over to be described, then redrawn from the description. Laugh at the result.'),
  ('often',98,2,'Visit a park or beach at sunset and walk barefoot for 10 minutes. Say one thing you want more of in life.'),
  ('often',98,3,'Go for a sunset jog or walk and take one photo each from the same spot at the finish line. Compare your angles.'),
  ('often',99,1,'Start an alphabet date list with a twist: draw letters from a bag, and each activity must be something neither of you has tried.'),
  ('often',99,2,'Pin every place that matters to you two on a map: first date, first kiss, favorite café. Add a note to each pin.'),
  ('often',99,3,'Go to a record store or music shop and each pick one vinyl or CD for the other. Play them on a speaker when you get home.'),
  ('often',100,1,'Try to learn the dance from a viral TikTok together and film your worst take. Keep it as your first inside joke of the week.'),
  ('often',100,2,'Without talking, guess each other''s answers to 10 questions, like favorite snack or dream trip. Compare and laugh at the score.'),
  ('often',100,3,'Do a movie marathon of a series you both love, like Harry Potter or Marvel. Take turns choosing the next one and make snacks for each.'),
  ('ldr',1,1,'Play the alphabet game: take turns naming a snack, a band, or a movie for every letter. No repeats, no hesitation, no mercy.'),
  ('ldr',1,2,'Take turns answering "What''s something you''re proud of that nobody knows about?" and cheer each other on.'),
  ('ldr',1,3,'Learn a basic card trick from YouTube and test it on your partner over camera.'),
  ('ldr',2,1,'Play Skribbl.io for 15 minutes. Whoever loses the most rounds has to use a silly nickname for the rest of the call.'),
  ('ldr',2,2,'Have a breakfast date call: each eat whatever you have and share one thing you''re looking forward to today.'),
  ('ldr',2,3,'Learn a quick origami figure from YouTube and race to finish. Show off your results on camera.'),
  ('ldr',3,1,'Each play the worst song in your library and explain why it''s secretly your guilty pleasure. Vote on who wins the cringe crown.'),
  ('ldr',3,2,'Call your partner unexpectedly just to say you''re thinking about them. Keep it short and sweet.'),
  ('ldr',3,3,'Make a mocktail or coffee from what you have and plate it nicely. Your partner votes on the most Instagram-worthy.'),
  ('ldr',4,1,'Take turns being a fortune teller and predict your partner''s next 24 hours with mystical gestures and total confidence.'),
  ('ldr',4,2,'Eat dinner together on video and share your favorite meal memory. Your partner asks what the food reminds you of.'),
  ('ldr',4,3,'Build a dream road trip on Google Maps with 5 stops. Pick a theme, like best tacos or best views, and add a playlist.'),
  ('ldr',5,1,'Play Higher or Lower with TikTok view counts. Scroll, guess if the next video has more or fewer views, and keep a streak.'),
  ('ldr',5,2,'Show your partner three photos that show who you were a year ago and tell them what''s changed.'),
  ('ldr',5,3,'Turn a screenshot of your partner''s face from the call into a sticker for iMessage or WhatsApp. Send it right away.'),
  ('ldr',6,1,'Try a viral TikTok dance together and see who loses coordination first. Rate each other''s moves from 1 to 10.'),
  ('ldr',6,2,'Each pick 3 songs that remind you of the other and play them on speaker. Your partner guesses why each one made the list.'),
  ('ldr',6,3,'Put on a movie with Teleparty or screen share and keep the camera on. React to the best scene and rewind it once.'),
  ('ldr',7,1,'Pick any TikTok sound and each perform your own version on camera. Vote on whose is cringier, then post it or delete it.'),
  ('ldr',7,2,'Tell each other what you''re most looking forward to in the next 6 months. Compare and pick one thing you''re both excited about.'),
  ('ldr',7,3,'Do a quick stretch together before bed. Take turns choosing the next stretch and describing how it feels.'),
  ('ldr',8,1,'Show your blurriest photo of the month and tell the story behind it. Best excuse wins.'),
  ('ldr',8,2,'Take a walk and show each other your neighborhood''s favorite spot, like a coffee shop or park bench, and share a memory there.'),
  ('ldr',8,3,'Draw each other''s face in 60 seconds while on video, no peeking at your paper. Hold them up to the camera at the same time and rate the chaos.'),
  ('ldr',9,1,'Each grab a random item from your fridge and eat it on camera like a gourmet. Your partner rates it out of 10 and names the dish.'),
  ('ldr',9,2,'Tell your partner what part of their day you wish you could have been there for and why.'),
  ('ldr',9,3,'Ask your partner to pick a challenge for you and do it live on camera. Swap roles after.'),
  ('ldr',10,1,'Draw your partner''s pet or a random object from memory in your Notes app. Show it to them and let them guess what it is.'),
  ('ldr',10,2,'Step outside and describe what the air smells and feels like. Share the weather where you are and what it reminds you of.'),
  ('ldr',10,3,'Play a round of Kahoot or Trivia Crack with your partner on a call. Make up your own questions about each other.'),
  ('ldr',11,1,'Learn a 30-second magic trick from YouTube and perform it for your partner. Judge by how convincing the lie is.'),
  ('ldr',11,2,'Take turns picking your all-time favorite movie and watch the first 20 minutes of each together on call. Pause to explain why it''s a masterpiece.'),
  ('ldr',11,3,'Organize your camera roll or phone apps together. Delete 10 photos each and show off your favorite find.'),
  ('ldr',12,1,'Edit a goofy photo of your partner in CapCut or Instagram and send it back within 2 minutes. Best edit wins.'),
  ('ldr',12,2,'Send a random thinking-of-you voice note right now describing what you were doing when your partner crossed your mind.'),
  ('ldr',12,3,'Each make a mug cake or microwave dessert in 5 minutes. Eat it together and compare.'),
  ('ldr',13,1,'Show your partner your go-to late-night snack and defend your choice like a lawyer. Your partner delivers the verdict.'),
  ('ldr',13,2,'Show each other your favorite photo from this month and tell the story. Your partner asks what they''d notice if they were there.'),
  ('ldr',13,3,'Study or work together on video for 25 minutes in a Pomodoro, then take a 5-minute break to chat. Repeat once and compare progress.'),
  ('ldr',14,1,'Do a blanket-fort tour on video. Show your cozy setup and rate each other''s comfort level out of 10.'),
  ('ldr',14,2,'Google the 36 Questions to Fall in Love and ask each other the first three. Take your time with every answer.'),
  ('ldr',14,3,'Pick a new movie neither of you has seen from Letterboxd''s top list and watch it together. Rate it afterward.'),
  ('ldr',15,1,'Step outside and do the silliest walk possible while your partner narrates your fashion show.'),
  ('ldr',15,2,'Say three things you admire about your partner''s character, not their looks, then ask them to say one thing back.'),
  ('ldr',15,3,'Start a Spotify Blend and see your compatibility score. Pick the first song that comes up and talk about it.'),
  ('ldr',16,1,'Watch a cringey TikTok compilation together on screen share. Whoever laughs first loses a point.'),
  ('ldr',16,2,'Tell your partner what you love about the way they talk, text, or tell stories. Mention a recent example.'),
  ('ldr',16,3,'Do a 10-minute partner workout on video: each follow the same YouTube routine and count reps out loud for each other.'),
  ('ldr',17,1,'Play Gartic Phone on a call. Draw ridiculous prompts, guess each other''s masterpieces, and laugh at how wrong it gets.'),
  ('ldr',17,2,'Ask each other "When did you feel most loved this year?" and share the moment in detail. Then say thanks.'),
  ('ldr',17,3,'Clean your room together on call, each tidying one corner. Show each other the before and after.'),
  ('ldr',18,1,'Design a ridiculous fake movie poster of your relationship on your phone, with a title and tagline. Your partner rates it out of 10.'),
  ('ldr',18,2,'Tell each other about a person who influenced who you are today. Your partner asks what you learned from them.'),
  ('ldr',18,3,'Send a 10-second video of something that made you smile today to your partner right now.'),
  ('ldr',19,1,'Play Wordle together: both solve today''s puzzle without talking, then reveal your guesses. Fewest tries wins and the loser has to hype the winner up.'),
  ('ldr',19,2,'Watch a nostalgic YouTube video from your childhood and share what it reminds you of. Your partner shares theirs.'),
  ('ldr',19,3,'Take a photo of something blue near you, then have your partner find something blue too. Swap and compare.'),
  ('ldr',20,1,'Play Never Have I Ever with the silliest topics you can think of. Keep score on your fingers and tell the best story.'),
  ('ldr',20,2,'Go for a sunset walk on a call and describe every color in the sky in detail. Compare skies at the end.'),
  ('ldr',20,3,'Make a 5-song playlist together on Spotify live, adding one song each in turns. Title it with an inside joke.'),
  ('ldr',21,1,'Play Two Truths and a Lie with your three weirdest stories from this year. Your partner has to catch the lie.'),
  ('ldr',21,2,'Pick an episode of a show you both love and rewatch your favorite scene together. Say why it''s your favorite.'),
  ('ldr',21,3,'Pick a Pinterest board topic for each other and find the best pin for it in 3 minutes. Show off your finds.'),
  ('ldr',22,1,'Try a TikTok yoga pose challenge together. Hold each pose for 10 seconds and score each other''s wobbles.'),
  ('ldr',22,2,'Take turns answering "What''s something you''ve never told me?" Keep it light, no pressure, and listen without interrupting.'),
  ('ldr',22,3,'Build a mini diorama from stuff on your desk and show it to your partner. They guess what scene it is.'),
  ('ldr',23,1,'Open GeoGuessr and take turns guessing where you got dropped. The loser has to describe the other''s hometown in a fake tour guide voice.'),
  ('ldr',23,2,'Screenshot your favorite moment from your chat history and share what you were feeling then.'),
  ('ldr',23,3,'Make the same 3-ingredient snack at the same time and compare. Rate each other''s presentation like a food show.'),
  ('ldr',24,1,'Watch the first 5 minutes of three random Netflix titles and bet on which one is best. The winner picks tonight''s show.'),
  ('ldr',24,2,'Ask each other "What''s one thing that made you smile today?" Then follow up with three questions about the story.'),
  ('ldr',24,3,'Take a photo of something on your desk and edit it into a luxury ad in a free photo app. Your partner guesses what the object is.'),
  ('ldr',25,1,'Screenshot your Notes app and read the weirdest line out loud with total confidence. Your partner guesses the context.'),
  ('ldr',25,2,'Take a night walk on call, keep the volume low, and talk about whatever comes up. No scrolling allowed.'),
  ('ldr',25,3,'Take a free Duolingo lesson together in a language you''ve both wanted to learn and quiz each other afterward.'),
  ('ldr',26,1,'Play a song intro for 3 seconds on Spotify and make your partner guess it. Loser has to sing the next song''s chorus loudly.'),
  ('ldr',26,2,'Give your partner a heart report: tell them the top three things you miss about them right now.'),
  ('ldr',26,3,'Cook a TikTok recipe together, each in your own kitchen, and see whose turns out closer to the video.'),
  ('ldr',27,1,'Learn to say a silly phrase in another language using Google Translate, then say it to your partner with a straight face.'),
  ('ldr',27,2,'Share three words that describe how your week felt and explain each one. Your partner picks the word they''d change.'),
  ('ldr',27,3,'Play a co-op game like Overcooked, It Takes Two, or Fall Guys together for 20 minutes. Celebrate each win with a screenshot.'),
  ('ldr',28,1,'Swap your camera roll''s last 5 photos on screen share and roast each other''s photography skills lovingly.'),
  ('ldr',28,2,'Do a morning coffee call in pajamas before the day starts. Each share one intention for the day.'),
  ('ldr',28,3,'Record a 10-second video message for your partner''s next bad day and send it. They can open it whenever they need it.'),
  ('ldr',29,1,'Scroll Reddit''s r/AskReddit together, read the weirdest top comments aloud, and vote on the most unhinged answer.'),
  ('ldr',29,2,'Describe your perfect lazy Sunday in detail, then compare it to your partner''s and mash them into one combined version.'),
  ('ldr',29,3,'Play a puzzle game like Sudoku or an online jigsaw together. Share your screen and solve it as a team.'),
  ('ldr',30,1,'Make a funny meme from a screenshot of your partner''s face on the call. Send it right away and see who laughs first.'),
  ('ldr',30,2,'Look through your oldest photos together on screen share and share what you remember about each moment.'),
  ('ldr',30,3,'Try a speed-cubing tutorial on YouTube and compare your progress after 10 minutes. Cheer each other on.'),
  ('ldr',31,1,'Do your skincare routine on video and roast each other''s weirdest product. Share your favorite hack.'),
  ('ldr',31,2,'Open a Spotify Blend and listen to the first 5 songs together. Say what each one reminds you of.'),
  ('ldr',31,3,'Step outside and find three interesting things to show your partner, like a weird plant, a cat, or a cool sign.'),
  ('ldr',32,1,'Hop on a game of Among Us or Jackbox and be each other''s most dramatic suspect. Best liar gets bragging rights for the week.'),
  ('ldr',32,2,'Scroll your camera roll together and each pick the photo of the two of you that makes you smile most. Say why.'),
  ('ldr',32,3,'Do a voiceover for your partner''s actions like an epic narrator while they walk around their room.'),
  ('ldr',33,1,'Hold a plank on video and tell the funniest story you can to make your partner break first.'),
  ('ldr',33,2,'Do a post-work decompress call: tell each other the best and worst part of your day while lying down.'),
  ('ldr',33,3,'Create a playlist called Songs for the next time we see each other and add 3 songs each. Play your favorite first.'),
  ('ldr',34,1,'Surprise your partner with a voice message of you singing their name to a famous song. Wait for their reaction.'),
  ('ldr',34,2,'Tell your partner what you''re most grateful for about this relationship right now. Keep it real, not polished.'),
  ('ldr',34,3,'Play Minecraft or Roblox together for 20 minutes and build a tiny house for the two of you. Spend the rest decorating it.'),
  ('ldr',35,1,'Take screenshots of each other mid-laugh on the call and rank them by how unflattering they are.'),
  ('ldr',35,2,'Watch a sunrise or sunset livestream on YouTube from a place you both want to visit. Dream out loud about going together.'),
  ('ldr',35,3,'Make a photo collage of your call using screenshots in the Photos app. Share it with your partner.'),
  ('ldr',36,1,'Have a lip-sync battle on video with a song from your partner''s Spotify playlist. Commit fully, no laughing, and vote on the winner.'),
  ('ldr',36,2,'Tell your partner three little things they do that make you feel safe. Say them slowly and watch their reaction.'),
  ('ldr',36,3,'Create a couples'' Wrapped: pick your top 3 moments from this month and give each a title like a Spotify Wrapped slide.'),
  ('ldr',37,1,'Go on a walk and give each other a live tour of the weirdest thing you see outside. Rate each find out of 10.'),
  ('ldr',37,2,'Share the first thing you noticed about your partner when you met, and the moment you knew you liked them. Swap stories.'),
  ('ldr',37,3,'Browse Pinterest for your dream trip or home and share your top 3 pins with your partner.'),
  ('ldr',38,1,'Play karaoke on YouTube: pick a duet and sing it together, off-key and as dramatic as you can.'),
  ('ldr',38,2,'Look into the camera for 20 seconds without speaking and just smile at each other. Then say what you''re thinking.'),
  ('ldr',38,3,'Pick a random character from a show and spend 5 minutes talking like them. Your partner guesses who you are.'),
  ('ldr',39,1,'Play charades on video: act out movies for 60 seconds each. Whoever guesses more titles picks the next call''s activity.'),
  ('ldr',39,2,'Pick a place on Google Maps you''d both love to visit and plan a dream day there out loud for 10 minutes.'),
  ('ldr',39,3,'Try a guided meditation on Spotify or YouTube together for 5 minutes and share how you felt afterward.'),
  ('ldr',40,1,'Take turns giving each other the most over-the-top compliment possible, like a Shakespearean love scene. Vote on whose is cringier.'),
  ('ldr',40,2,'Pick a country on Google Earth, zoom in on a random spot, and talk about the life you''d have there together.'),
  ('ldr',40,3,'Do a quick karaoke duet on YouTube and record it on your phone. Watch it back and laugh.'),
  ('ldr',41,1,'Both open YouTube and search "worst movie trailers." Watch the top result in sync, then give it a Rotten Tomatoes score.'),
  ('ldr',41,2,'Share the first meal you''d cook for your partner if they were visiting and why you''d choose it.'),
  ('ldr',41,3,'Learn five words in sign language or another language on YouTube and use them in a short conversation.'),
  ('ldr',42,1,'Play 20 Questions on call: think of a celebrity, answer only yes or no. Whoever needs more guesses owes a silly voice message.'),
  ('ldr',42,2,'Take a stroll in your city while on call and describe what you''d show your partner if they were visiting.'),
  ('ldr',42,3,'Make a 3-emoji summary of your week and have your partner decode it. Compare how close they got.'),
  ('ldr',43,1,'Watch a famous movie trailer and take turns predicting the plot twist. Whoever''s closer to the real ending wins.'),
  ('ldr',43,2,'Make tea or hot chocolate and sip together in comfortable silence for 10 minutes before chatting.'),
  ('ldr',43,3,'Act out a scene from your partner''s favorite movie, with them directing. See how well you can copy it.'),
  ('ldr',44,1,'Take 10 selfies in 30 seconds with a different face in each, then show your partner. They pick the best and the worst.'),
  ('ldr',44,2,'Share one fear you''ve outgrown and one you still have. Your partner shares one of theirs too.'),
  ('ldr',44,3,'Make a fake commercial for something in your room, like a pillow or a mug, and perform it on camera with full enthusiasm.'),
  ('ldr',45,1,'Text your partner a dramatic movie quote out of nowhere and see how they respond.'),
  ('ldr',45,2,'Share the song or scene that makes you think of them most and say why, then tell them which part you love.'),
  ('ldr',45,3,'Draw a quick 4-panel comic of your day in your Notes app. Share it and let your partner narrate the speech bubbles out loud.'),
  ('ldr',46,1,'Put on a Netflix reality show at the same time, mute it, and voice the characters yourselves with made-up dialogue.'),
  ('ldr',46,2,'Do a rose, bud, thorn on video: your best moment today, something you''re excited about, and one annoying thing. Your partner just listens and reacts.'),
  ('ldr',46,3,'Make a quick CapCut edit of your funniest call screenshot with music. Send it to your partner and watch their reaction.'),
  ('ldr',47,1,'Watch old Vine compilations or YouTube Shorts on a call. Pause on the funniest moment and recreate it on camera.'),
  ('ldr',47,2,'Imagine your first day together after seeing each other again. Describe it hour by hour and let your partner add details.'),
  ('ldr',47,3,'Play a round of online chess on Chess.com. The winner picks the next song on speaker.'),
  ('ldr',48,1,'Cook your regular dinner on call and race to finish first. Loser narrates the other''s plate.'),
  ('ldr',48,2,'Put on a lo-fi YouTube stream, dim the lights, and just exist on video without an agenda. Share one thing on your mind.'),
  ('ldr',48,3,'Decide on a destination you''d both love and pick the first 5 things you''d do there. Rank them together.'),
  ('ldr',49,1,'Do a food face-off on video: show your lunch, pitch why it''s better, and let your partner vote. Loser picks the next call''s snack.'),
  ('ldr',49,2,'Put on a slow playlist on Apple Music or Spotify and dance in your room together on video until the song ends.'),
  ('ldr',49,3,'Try a simple recipe from TikTok at the same time, like a 3-ingredient mug cake, and compare the results on video.'),
  ('ldr',50,1,'Pretend to be a Michelin-star chef and narrate your snack like it''s a gourmet dish. Your partner is the food critic.'),
  ('ldr',50,2,'Ask each other "What''s a small thing I do that you secretly love?" and swap answers.'),
  ('ldr',50,3,'Pick a random song for your partner and play it as a surprise. They have to guess why you picked it.'),
  ('ldr',51,1,'Eat your next snack in the most dramatic way possible, like an ASMR video. Your partner scores the crunch factor out of 10.'),
  ('ldr',51,2,'Take turns saying "I appreciate you because..." with a new reason each round until one of you runs out.'),
  ('ldr',51,3,'Play a free online escape room together on screen share and solve every puzzle as a team.'),
  ('ldr',52,1,'Do a 25-minute study or work session on call, then a 5-minute dance break. Repeat and rate each other''s productivity at the end.'),
  ('ldr',52,2,'Walk and talk: both step outside at the same time, flip your camera around, and take turns showing one thing you''d want your partner to see.'),
  ('ldr',52,3,'Play Pokemon GO from your own locations at the same time and brag about your catches live.'),
  ('ldr',53,1,'Race to do the most jumping jacks in 30 seconds on camera. Loser does 5 extra and compliments the winner.'),
  ('ldr',53,2,'Watch a short documentary on YouTube or Netflix about something your partner loves. Ask them questions afterward.'),
  ('ldr',53,3,'Screenshot a moment from your call and edit it into a movie poster with a caption. Send it to your partner.'),
  ('ldr',54,1,'Act out a dramatic breakup scene over something silly, like pineapple on pizza, then burst out laughing and make up.'),
  ('ldr',54,2,'Take turns telling each other 3 things you noticed about them this week that you never said out loud. Keep it quick, no overthinking.'),
  ('ldr',54,3,'Try a 5-minute Pilates or yoga flow from YouTube side by side. Check each other''s form and cheer each other on.'),
  ('ldr',55,1,'Play Pictionary using only the Notes app on your phone. Draw with your finger, hold it up to the camera, and guess fast.'),
  ('ldr',55,2,'Play your favorite love song on speaker and sing along without caring how it sounds.'),
  ('ldr',55,3,'Design a fake restaurant menu for your relationship on your phone, like the Late-Night Text Special. Read it aloud like a waiter.'),
  ('ldr',56,1,'Pick a random movie on Netflix with a rating under 3 stars and watch it ironically. Rate each scene out of 10.'),
  ('ldr',56,2,'Take turns completing the sentence "I felt closest to you when..." three times each. Don''t overthink it.'),
  ('ldr',56,3,'Do a voiceover for a silent TikTok or meme clip, then play it together and vote on the funniest take.'),
  ('ldr',57,1,'Eat dinner on a call and each give it a Yelp-style review out loud. Whoever gives the more unhinged review wins.'),
  ('ldr',57,2,'Each share one thing you''re anxious about this month while the other just listens. No advice unless asked, just say "I''m here."'),
  ('ldr',57,3,'Go for a run or bike ride on a call, each in your own city. Share what you see on the way.'),
  ('ldr',58,1,'Pick a fake holiday like National Pizza Day and celebrate it on video with an over-the-top toast.'),
  ('ldr',58,2,'Play a song that reminds you of the first time you two met and share the memory that goes with it.'),
  ('ldr',58,3,'Record a quick reaction video to your partner''s silliest message and send it back. Keep the energy high.'),
  ('ldr',59,1,'Take a walk and play I Spy over video. Your partner has to guess your item before you reach the next corner.'),
  ('ldr',59,2,'Describe your dream apartment together on video. Each name one thing you can''t live without in a shared home.'),
  ('ldr',59,3,'Play Stardew Valley or Animal Crossing together and visit each other''s farm or island. Screenshot your favorite spot.'),
  ('ldr',60,1,'Show the most chaotic photo in your camera roll from this month and tell the story. Your partner gives it a movie title.'),
  ('ldr',60,2,'Ask each other "What''s a memory of us you replay in your head?" and tell it from your point of view.'),
  ('ldr',60,3,'Record a fake podcast intro for your relationship, with a name and a theme song. Play it back to your partner on call.'),
  ('ldr',61,1,'Scroll back to your oldest photo on your phone and explain what was going on. Your partner guesses the year.'),
  ('ldr',61,2,'Show your partner your favorite tree, plant, or view from your window and tell them why it matters to you.'),
  ('ldr',61,3,'Throw a mini holiday party on video: wear festive outfits, put on a playlist, and make a toast together.'),
  ('ldr',62,1,'Put on a random song on shuffle and make up a dance move for every beat. Your partner copies and adds their own twist.'),
  ('ldr',62,2,'Give your partner a virtual tour of your commute and tell them one thing you think about every day on the way.'),
  ('ldr',62,3,'Wear the same silly hat or accessory on video and celebrate a made-up holiday of your choice.'),
  ('ldr',63,1,'Play rock, paper, scissors on camera, best of 7. The loser has to say "you''re the greatest" in a dramatic movie-trailer voice.'),
  ('ldr',63,2,'Pick a music video on YouTube that matters to you and watch it together. Say why it hits you every time.'),
  ('ldr',63,3,'Step outside and record 10 seconds of the most calming sound you can find, like wind or birds, and play it for your partner.'),
  ('ldr',64,1,'Ask each other the silliest Would you rather questions you can think of and defend your answers like a lawyer.'),
  ('ldr',64,2,'Name one habit of theirs you secretly find adorable and explain why. Bonus points if they think it''s annoying.'),
  ('ldr',64,3,'Film a mock news report about your partner''s day with your Camera app. Send it to them as a surprise.'),
  ('ldr',65,1,'Take turns being a nature documentary narrator for whatever your partner is doing on camera. Bonus points for David Attenborough voices.'),
  ('ldr',65,2,'Tell your partner what you''d do first if you could teleport to them right now. Describe every detail.'),
  ('ldr',65,3,'Play a song with no lyrics and make up lyrics together on the spot. Record your masterpiece.'),
  ('ldr',66,1,'Do a dramatic reading of your last 5 texts to each other in the most over-the-top voice you can. Your partner rates the performance.'),
  ('ldr',66,2,'Do a 10-minute cozy call with the lights dimmed and no talking, just being together. Then each say how it felt.'),
  ('ldr',66,3,'Play Mario Party or a Jackbox minigame together online and keep a running scoreboard of silly nicknames.'),
  ('ldr',67,1,'Show off your best bed-head hair on camera and compare with your partner. Whoever has the wilder look wins.'),
  ('ldr',67,2,'Say one thing you love about your partner''s voice, style, or energy. Make it personal and specific.'),
  ('ldr',67,3,'Do your laundry or dishes together on call and make it a race. Winner picks tonight''s movie.'),
  ('ldr',68,1,'Act out your day as a movie trailer with epic narration, big music from your speaker, and a tagline.'),
  ('ldr',68,2,'Share a recent moment you felt homesick or lonely and what helped. Your partner shares one thing that helps them too.'),
  ('ldr',68,3,'Make a wanted poster for your partner on your phone with a silly crime like stealing hearts and the blanket.'),
  ('ldr',69,1,'Share your Spotify Wrapped or top songs and roast each other''s most-played track. Bonus points for the most embarrassing one.'),
  ('ldr',69,2,'Do a mini year in review on call: each share three highlights from this year and what you''re hoping for next.'),
  ('ldr',69,3,'Learn the chorus dance of a K-pop song from a YouTube tutorial side by side and perform it together at the same time.'),
  ('ldr',70,1,'Make instant ramen or a snack on camera and add the weirdest topping from your kitchen. Your partner judges the final creation.'),
  ('ldr',70,2,'Ask each other "What do you need more of from me right now?" and listen. Say thank you for whatever comes up.'),
  ('ldr',70,3,'Design a couple coat of arms in Canva with one symbol each. Show your partner and explain what it means.'),
  ('ldr',71,1,'Pretend you''re hosting a morning talk show and interview your partner about their most embarrassing story of the week.'),
  ('ldr',71,2,'Give a comfort corner tour: show where you go to feel safe at home and explain why it matters.'),
  ('ldr',71,3,'Record a 15-second TikTok skit starring both of you using screen recording on a call. Keep it as a private memory.'),
  ('ldr',72,1,'Send your partner a mystery photo of an object and make them guess what it is by asking only yes or no questions.'),
  ('ldr',72,2,'Pick a date that matters to your relationship and each share the one moment you''ll never forget from that day.'),
  ('ldr',72,3,'Pick a song and make up a silly dance together on camera. Teach each other the moves and perform it once for each other.'),
  ('ldr',73,1,'Find the ugliest building on your street using Google Maps Street View and rate its design out of 10.'),
  ('ldr',73,2,'Stay on a quiet call while each doing your own thing, like reading or scrolling, just to feel less far apart.'),
  ('ldr',73,3,'Make a classic grilled cheese or ramen at the same time and add your own secret twist. Taste test on camera.'),
  ('ldr',74,1,'Learn to fold a paper airplane from a YouTube video and see whose flies farthest on camera.'),
  ('ldr',74,2,'Take turns playing a song from your childhood and tell the story that goes with it. Listen quietly while it plays.'),
  ('ldr',74,3,'Make a smoothie bowl with whatever fruit you have and decorate it. Show it off on camera.'),
  ('ldr',75,1,'Fold laundry on camera and rate each other''s technique. Winner picks the next call''s playlist.'),
  ('ldr',75,2,'Put on your partner''s favorite comfort show on Netflix, watch one episode together, and let them tell you why they love it.'),
  ('ldr',75,3,'Play a free browser game like Slither.io or Agar.io on a call. Team up and take on everyone else.'),
  ('ldr',76,1,'Both look outside and describe the weather like a dramatic news anchor, with a breaking-news voice and a live report.'),
  ('ldr',76,2,'Plan your perfect 24 hours together in one city. Each name 3 stops, then swap and change one stop of the other''s plan.'),
  ('ldr',76,3,'Take a selfie at the same time every 5 minutes during the call. At the end, put them side by side and see how you changed.'),
  ('ldr',77,1,'Role-play as customer and waiter: order the world''s most complicated coffee while the other stays calm and keeps up.'),
  ('ldr',77,2,'Go on a coffee run together: both walk to your closest cafe on video and share what you''d order if you were together.'),
  ('ldr',77,3,'Watch a 10-minute TikTok or YouTube rabbit hole on a topic your partner picked. Rate how weird it got.'),
  ('ldr',78,1,'Screenshot your Instagram Explore page and let your partner guess what your algorithm thinks about you. Rate the accuracy.'),
  ('ldr',78,2,'Look at the stars or moon from your own window at the same time. Take a photo and say one thing you''d tell the sky.'),
  ('ldr',78,3,'Hold a wall sit or plank challenge on camera and see who lasts longer. Tell stories while you hold.'),
  ('ldr',79,1,'Find a random parked car or dog on your walk and give it a backstory on video. Your partner adds a plot twist.'),
  ('ldr',79,2,'Share the song you''ve had on repeat this week and tell your partner why it matches your mood.'),
  ('ldr',79,3,'Take a photo of your view right now and ask your partner to guess where it is. Share the story.'),
  ('ldr',80,1,'Pick a celebrity and answer every question your partner asks in their voice for 5 minutes. They have to guess who it is.'),
  ('ldr',80,2,'Do your nightly routine on call: brush teeth, wash your face, and wind down together. Say goodnight like you mean it.'),
  ('ldr',80,3,'Spin a globe or pick a random country on Google Earth. Plan a fake weekend there out loud for 10 minutes.'),
  ('ldr',81,1,'Do a sports commentary of your partner brushing their teeth or making a snack, with play-by-play and a post-game interview.'),
  ('ldr',81,2,'Share one childhood memory you think about often and what it says about you. Your partner asks two follow-up questions.'),
  ('ldr',81,3,'Make a playlist cover for your relationship using a photo of you two and a funny title. Set it on your shared Spotify playlist.'),
  ('ldr',82,1,'Show your partner your pet or a plant and give them an over-the-top introduction. Your partner rates the cuteness out of 10.'),
  ('ldr',82,2,'Say "I''m proud of you for..." five times about your partner this month, with a different reason each time.'),
  ('ldr',82,3,'Shazam a song playing near you and share what it is. Your partner has to guess how it makes you feel.'),
  ('ldr',83,1,'Take turns naming the clouds you see outside with ridiculous names and explaining the backstory behind each.'),
  ('ldr',83,2,'Each describe your comfort food and the memory attached to it. Your partner shares theirs and you compare.'),
  ('ldr',83,3,'Take a 15-minute walk together on call and compare step counts at the end in your Health apps.'),
  ('ldr',84,1,'FaceTime your partner suddenly and pretend to be tech support. See how long they play along before cracking up.'),
  ('ldr',84,2,'Tell your partner the moment you realized you were falling for them. Be as dramatic and honest as possible.'),
  ('ldr',84,3,'Watch a 10-minute YouTube drawing tutorial and draw along. Compare your results and rate each other''s effort.'),
  ('ldr',85,1,'Do a 5-minute workout from YouTube on camera and narrate each other''s form like sports commentators.'),
  ('ldr',85,2,'Show your partner one photo of a place that feels like home to you and describe why.'),
  ('ldr',85,3,'Record a 20-second fake horror-movie scene using only your phone''s flashlight and one jump scare for your partner.'),
  ('ldr',86,1,'Have a pajama fashion show: show your most ridiculous PJs, pose like a model, and rate each other''s outfits.'),
  ('ldr',86,2,'Cook dinner on video together, each in your own kitchen. Share what you''re making and talk like it''s a shared meal.'),
  ('ldr',86,3,'Make a 3-song mood board of your week on Spotify and explain each pick. Your partner adds one song.'),
  ('ldr',87,1,'Guess the song from a one-word lyric hint on call. The loser has to hum the next song instead of speaking.'),
  ('ldr',87,2,'Make the same tea or coffee at the same time and have a quiet 10-minute conversation while you sip.'),
  ('ldr',87,3,'Sketch a quick map of the first place you''ll go together after meeting and mark the top 3 spots on it.'),
  ('ldr',88,1,'Do your best impression of your partner for one minute while they rate how accurate it is out of 10. Then switch.'),
  ('ldr',88,2,'Ask each other "What''s your biggest dream right now?" and don''t hold back. Your partner''s job is to hype it up.'),
  ('ldr',88,3,'Do a quick New Year''s resolution check-in on video. Each share one goal and one thing you did well so far.'),
  ('ldr',89,1,'Do a quick Duolingo lesson in a language neither of you knows. Take turns using what you learned in a fake conversation.'),
  ('ldr',89,2,'Pick a movie scene that made you cry and watch it together. Share why it hit you.'),
  ('ldr',89,3,'Plan your week together on a call. Each share three things you''re excited about and one you''d like help with.'),
  ('ldr',90,1,'Pick one reality dating show clip on YouTube, watch it together, and predict who gets rejected first.'),
  ('ldr',90,2,'On your next anniversary, tell each other the biggest thing you''ve learned from each other over the past year.'),
  ('ldr',90,3,'Pick a city on Google Maps and plan a 3-stop date together. Each find one place on Street View and share why you picked it.'),
  ('ldr',91,1,'Play Heads Up! on your phones by holding them to your forehead on video. Your partner acts out the words, you guess.'),
  ('ldr',91,2,'Play high, low, buffalo about your week: the highest point, the lowest point, and something random that made you laugh.'),
  ('ldr',91,3,'Dance to a random playlist for 5 minutes with the camera on. Whoever stops first picks the next song.'),
  ('ldr',92,1,'Each make a mocktail or hot drink with whatever you have and give it a ridiculous name. Your partner rates the name first.'),
  ('ldr',92,2,'Step outside for 5 minutes of fresh air together on video. Take 3 deep breaths and say one thing you''re grateful for.'),
  ('ldr',92,3,'Start the same Netflix episode at the same second and pause whenever you want to react. No spoilers, only commentary.'),
  ('ldr',93,1,'Watch a Disney+ classic from your childhood and pause to fight over the best song or character. Winner gets bragging rights.'),
  ('ldr',93,2,'Describe your partner''s laugh in your own words and tell them which moment made it your favorite.'),
  ('ldr',93,3,'Learn the chorus of a song on guitar or piano from YouTube, or hum it together. Show your progress at the end.'),
  ('ldr',94,1,'Have a pillow fight with your camera as the judge: throw a pillow at the screen when your partner says something silly. Keep score.'),
  ('ldr',94,2,'Tell your partner one thing they did recently that made your day easier or happier. Be specific and say why it mattered.'),
  ('ldr',94,3,'Plan a surprise date for your partner''s next visit and give them just 3 clues. They have to guess what it is.'),
  ('ldr',95,1,'Put on your most festive outfit for whatever holiday is next and do a mini fashion show on video. Your partner scores your look.'),
  ('ldr',95,2,'Do a 25-minute study or work session on call. Check in at the end and tell each other one thing you accomplished.'),
  ('ldr',95,3,'Show each other your view at sunset and take a screenshot. Compare colors and pick the winner.'),
  ('ldr',96,1,'Pretend you''re a tour guide showing your partner your bedroom like it''s a historic landmark, with ridiculous "facts."'),
  ('ldr',96,2,'Have a sleepover call: get in bed, prop your phone on a pillow, and talk about your weirdest childhood memories until someone falls asleep.'),
  ('ldr',96,3,'Take a photo of yourself in a new pose every 10 seconds for a minute and send them to your partner as a burst.'),
  ('ldr',97,1,'Take turns guessing what''s in each other''s fridge before the camera reveals it. Most correct guesses wins.'),
  ('ldr',97,2,'Open the Photos app and show the last photo you took of something that reminded you of your partner. Say why.'),
  ('ldr',97,3,'Make a bucket list of 5 things you want to do together. Take turns picking and ranking them from most exciting.'),
  ('ldr',98,1,'Use a Snapchat filter swap: each pick a filter for the other, screenshot the results, and vote on the best one.'),
  ('ldr',98,2,'Share your main character moment from this week and let your partner react like it''s a movie scene.'),
  ('ldr',98,3,'Imagine your dream pet together and decide on a name, a breed, and the first trick you''d teach it.'),
  ('ldr',99,1,'Fake an accent for a whole 10 minutes and have a serious conversation about your day. First to break character loses.'),
  ('ldr',99,2,'Fall asleep on call with a rain sounds playlist on Spotify. Whoever drifts off first wins the cozy crown.'),
  ('ldr',99,3,'Browse Airbnb or Zillow to find your dream home together. Take turns showing your favorites and explain why they''re perfect.'),
  ('ldr',100,1,'Use a Snapchat filter on video and talk seriously about your day. Whoever laughs first loses.'),
  ('ldr',100,2,'Send a voice note right now saying the exact thing you wish you could tell them in person. Keep it under 60 seconds.'),
  ('ldr',100,3,'Do a 10-minute Pinterest DIY, like a paper flower, and show your result to your partner.');

create or replace function public.burrow_date_ideas_v1(p_user uuid,p_pair text,p_action text,p_input jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  track date_ideas_tracks%rowtype;
  group_number integer;
  modern boolean := coalesce(p_input->>'deckVersion'='2',false);
  partner uuid;
  lo uuid;
  hi uuid;
  zone_name text;
  stamp timestamptz;
  today date;
  next_midnight timestamptz;
  r date_ideas_rounds%rowtype;
  item date_ideas_list%rowtype;
  cached burrow_command_receipts%rowtype;
  deck jsonb;
  previous_first_card text;
  rounds jsonb;
  picks text[];
  previous_picks text[];
  common_ids text[];
  amount integer;
  credit_low jsonb;
  credit_high jsonb;
  target uuid;
  event_type text;
  request jsonb;
  response jsonb;
  cmd text;
  done boolean;
  before_id uuid;
  before_time timestamptz;
  todo_count integer;
  done_count integer;
  wallet jsonb;
begin
  if p_user is null or p_pair is null or p_action is null or p_action not in ('mode','today','round','submit','seen','list','done','reschedule')
    then return '{"error":"invalid_request"}'::jsonb; end if;

  partner:=lock_burrow_pair(p_user);
  if partner is null or burrow_pair_version_v1(p_user,partner) is distinct from p_pair then
    return '{"error":"pair_changed"}'::jsonb;
  end if;
  lo:=least(p_user,partner);
  hi:=greatest(p_user,partner);
  stamp:=clock_timestamp();
  select zone into zone_name from date_ideas_calendars where pair_low=lo and pair_high=hi;

  if p_action in ('mode','today') then
    select * into track from date_ideas_tracks where pair_low=lo and pair_high=hi and pair_version=p_pair;
  end if;
  if p_action='mode' then
    if p_input->>'mode' is null or p_input->>'mode' not in ('often','ldr')
      or p_input->>'id' is null or p_input->>'version' is null then return '{"error":"invalid_request"}'::jsonb; end if;
    cmd:='date-ideas-mode:'||(p_input->>'id')::uuid;
    request:=jsonb_build_object('pair',p_pair,'mode',p_input->>'mode','version',p_input->'version');
    select * into cached from burrow_command_receipts where actor_id=p_user and command_key=cmd;
    if found then
      if cached.request is distinct from request then return '{"error":"idempotency_conflict"}'::jsonb; end if;
      return cached.response;
    end if;
    if coalesce(track.revision,0)<>(p_input->>'version')::integer then
      return '{"error":"mode_changed"}'::jsonb;
    end if;
    insert into date_ideas_tracks as t(pair_low,pair_high,pair_version,mode)
      values(lo,hi,p_pair,p_input->>'mode')
      on conflict(pair_low,pair_high,pair_version) do update set mode=excluded.mode,
        revision=t.revision+1 returning * into track;
    response:=jsonb_build_object('mode',track.mode,'revision',track.revision);
    insert into burrow_command_receipts(actor_id,command_key,request,response) values(p_user,cmd,request,response);
    return response;
  end if;
  if p_action='today' then
    if modern and track.mode is null then
      return jsonb_build_object('mode',null,'revision',0,'round',null,'earlier','[]'::jsonb,'serverNow',stamp);
    end if;
    if zone_name is null then
      select p.timezone_name into zone_name
      from profiles p join pg_timezone_names t on t.name=p.timezone_name where p.id=lo;
      zone_name:=coalesce(zone_name,'UTC');
      insert into date_ideas_calendars values(lo,hi,zone_name);
    end if;
    today:=(stamp at time zone zone_name)::date;
    next_midnight:=(today+1)::timestamp at time zone zone_name;
    -- Keep the pair's assigned deck even when neither phone has submitted yet.
    -- Older rounds without this marker retain their original grace period unless
    -- one is adopted as the current deck.
    select * into r from date_ideas_rounds
    where pair_low=lo and pair_high=hi and pair_version=p_pair
      and ((carry_over and settled_at is null) or day=today
        or (settled_at is null and expires_at>stamp)
        or (carry_over and settled_at at time zone zone_name >= today::timestamp))
    order by case when carry_over and settled_at is null then 0
      when day=today then 1
      when carry_over and settled_at is not null then 2
      when low_picks is not null or high_picks is not null then 3 else 4 end, day desc
    limit 1;
    if not found then
      if track.mode is not null then
        if not modern then return '{"error":"client_upgrade_required"}'::jsonb; end if;
        group_number:=case track.mode when 'often' then track.next_often else track.next_ldr end;
        select jsonb_agg(jsonb_build_object('id',mode||'-'||group_no||'-'||position,'body',body) order by position)
          into deck from date_ideas_group_cards where mode=track.mode and group_no=group_number;
        if coalesce(jsonb_array_length(deck),0)<>3 then return '{"error":"deck_unavailable"}'::jsonb; end if;
        update date_ideas_tracks set
          next_often=case when mode='often' then group_number%100+1 else next_often end,
          next_ldr=case when mode='ldr' then group_number%100+1 else next_ldr end
          where pair_low=lo and pair_high=hi and pair_version=p_pair;
      else
        -- Advance from the last deck that was actually assigned. Skipped calendar
        -- days must not make a carried deck reappear immediately after completion.
        select cards->0->>'id' into previous_first_card from date_ideas_rounds
        where pair_low=lo and pair_high=hi and pair_version=p_pair
        order by day desc limit 1;
        with available as (
          select id,body,row_number() over(order by md5(lo::text||hi::text||id),id)-1 as slot,
            count(*) over() as total
          from date_ideas_catalog where available
        )
        select jsonb_agg(jsonb_build_object('id',id,'body',body) order by position) into deck from (
          select id,body,mod(slot-mod(coalesce(
            (select prev.slot+5 from available prev where prev.id=previous_first_card),
            (today-date '2000-01-01')::bigint*5),total)+total,total) as position
          from available where total>=5
        ) slots where position<5;
        if coalesce(jsonb_array_length(deck),0)<>5 then return '{"error":"deck_unavailable"}'::jsonb; end if;
      end if;
      insert into date_ideas_rounds(pair_low,pair_high,pair_version,day,turnover_at,expires_at,cards,carry_over)
        values(lo,hi,p_pair,today,next_midnight,'9999-12-30 00:00:00+00',deck,true)
      returning * into r;
    elsif r.settled_at is null and (not r.carry_over or r.turnover_at<next_midnight) then
      update date_ideas_rounds set carry_over=true,expires_at='9999-12-30 00:00:00+00',
        turnover_at=next_midnight where id=r.id returning * into r;
    end if;
    if not modern and jsonb_array_length(r.cards)=3 then return '{"error":"client_upgrade_required"}'::jsonb; end if;
    select coalesce(jsonb_agg(date_ideas_round_view(s,p_user,stamp) order by s.day desc),'[]'::jsonb)
    into rounds from (
      select t.* from date_ideas_rounds t where t.pair_low=lo and t.pair_high=hi and t.pair_version=p_pair and t.id<>r.id and t.day<=today
      and ((t.settled_at is not null and case when p_user=lo then t.low_seen_at is null else t.high_seen_at is null end)
        or (t.settled_at is null and t.expires_at>stamp))
      order by t.day desc limit 12
    ) s;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return jsonb_build_object('mode',track.mode,'revision',coalesce(track.revision,0),'round',date_ideas_round_view(r,p_user,stamp),'earlier',rounds,'serverNow',stamp,'wallet',wallet);
  end if;

  if p_action='list' then
    if jsonb_typeof(p_input->'done') is distinct from 'boolean' then return '{"error":"invalid_request"}'::jsonb; end if;
    done:=(p_input->>'done')::boolean;
    if p_input->>'before' is not null then
      before_id:=(p_input->>'before')::uuid;
      select created_at into before_time from date_ideas_list
        where id=before_id and pair_low=lo and pair_high=hi and pair_version=p_pair;
      if not found then return '{"error":"invalid_request"}'::jsonb; end if;
    end if;
    select count(*) filter(where done_at is null),count(*) filter(where done_at is not null)
      into todo_count,done_count from date_ideas_list where pair_low=lo and pair_high=hi and pair_version=p_pair;
    select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'body',s.body,'version',s.version,'done',s.done_at is not null,'createdAt',s.created_at)
      order by s.created_at desc,s.id desc),'[]'::jsonb)
      into rounds from (
        select t.* from date_ideas_list t where t.pair_low=lo and t.pair_high=hi and t.pair_version=p_pair
          and (t.done_at is not null)=done
          and (before_id is null or (t.created_at,t.id)<(before_time,before_id))
        order by t.created_at desc,t.id desc limit 21
      ) s;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return jsonb_build_object('items',rounds,'todoCount',todo_count,'doneCount',done_count,'wallet',wallet);
  end if;

  if p_action in ('round','submit','seen') then
    select * into r from date_ideas_rounds where id=(p_input->>'id')::uuid
      and pair_low=lo and pair_high=hi and pair_version=p_pair;
    if not found then return '{"error":"round_not_found"}'::jsonb; end if;
    if p_action='round' and not modern and jsonb_array_length(r.cards)=3 then return '{"error":"client_upgrade_required"}'::jsonb; end if;
    if p_action='round' then return date_ideas_round_view(r,p_user,stamp); end if;
    if p_action='seen' then
      if r.settled_at is null then return '{"error":"result_not_ready"}'::jsonb; end if;
      if p_user=lo then update date_ideas_rounds set low_seen_at=coalesce(low_seen_at,stamp) where id=r.id;
      else update date_ideas_rounds set high_seen_at=coalesce(high_seen_at,stamp) where id=r.id; end if;
      return '{"seen":true}'::jsonb;
    end if;

    if jsonb_typeof(p_input->'votes') is distinct from 'array' then return '{"error":"invalid_request"}'::jsonb; end if;
    if jsonb_array_length(p_input->'votes')<>jsonb_array_length(r.cards)
      or exists(select 1 from jsonb_array_elements(p_input->'votes') v where jsonb_typeof(v)<>'boolean')
      then return '{"error":"invalid_request"}'::jsonb; end if;
    select coalesce(array_agg(c.value->>'id' order by c.ordinality),'{}') into picks
    from jsonb_array_elements(r.cards) with ordinality c
    where (p_input->'votes'->((c.ordinality-1)::integer))='true'::jsonb;
    previous_picks:=case when p_user=lo then r.low_picks else r.high_picks end;
    if previous_picks is not null then
      if previous_picks<>picks then return '{"error":"choices_already_submitted"}'::jsonb; end if;
      return date_ideas_round_view(r,p_user,stamp);
    end if;
    if not r.carry_over and stamp>=r.expires_at then return '{"error":"round_expired"}'::jsonb; end if;
    if not burrow_pair_economy_allowed_v1(p_user,partner) then return '{"error":"economy_not_available"}'::jsonb; end if;
    if p_user=lo then r.low_picks:=picks; else r.high_picks:=picks; end if;
    if r.low_picks is not null and r.high_picks is not null then
      select coalesce(array_agg(id),'{}') into common_ids from unnest(r.low_picks) id where id=any(r.high_picks);
      amount:=case when cardinality(common_ids)>0 or cardinality(r.low_picks)+cardinality(r.high_picks)=0 then 10 else 5 end;
      -- A reconnect creates a new private scope. A carried deck also counts on
      -- the shared calendar day it settles, so late completion cannot re-award that day.
      if not exists(select 1 from date_ideas_rounds prior where prior.pair_low=lo and prior.pair_high=hi
          and prior.id<>r.id and prior.settled_at is not null
          and (prior.day=r.day or (r.carry_over and prior.settled_at at time zone zone_name >= date_trunc('day',stamp at time zone zone_name)))) then
        credit_low:=change_carrot_balance_v1(lo,amount,'date_ideas_round','date_ideas',r.id::text,'date-ideas-round:'||r.id);
        credit_high:=change_carrot_balance_v1(hi,amount,'date_ideas_round','date_ideas',r.id::text,'date-ideas-round:'||r.id);
        if credit_low->>'error' is not null or credit_high->>'error' is not null then raise exception 'date_ideas_wallet_unavailable'; end if;
        r.low_coins:=(credit_low->>'delta')::integer;
        r.high_coins:=(credit_high->>'delta')::integer;
      end if;
      r.settled_at:=stamp;
      if r.carry_over then
        r.turnover_at:=(((stamp at time zone zone_name)::date+1)::timestamp at time zone zone_name);
      end if;
      insert into date_ideas_list(pair_low,pair_high,pair_version,idea_id,body)
        select lo,hi,p_pair,c->>'id',c->>'body' from jsonb_array_elements(r.cards) c where (c->>'id')=any(common_ids)
        on conflict(pair_low,pair_high,pair_version,idea_id) do nothing;
      event_type:='date_ideas_result';
    else
      event_type:='date_ideas_invite';
    end if;
    update date_ideas_rounds set low_picks=r.low_picks,high_picks=r.high_picks,settled_at=r.settled_at,
      low_coins=r.low_coins,high_coins=r.high_coins,turnover_at=r.turnover_at where id=r.id;
    target:=partner;
    insert into notification_outbox(recipient_user_id,event_key,event_type,payload,expires_at)
      values(target,event_type||':'||r.id,event_type,jsonb_build_object('roundId',r.id,'pairVersion',p_pair),
        case when r.settled_at is null then least(r.expires_at,stamp+interval '48 hours') else stamp+interval '24 hours' end)
      on conflict(recipient_user_id,event_key) do nothing;
    select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
    return date_ideas_round_view(r,p_user,stamp)||jsonb_build_object('wallet',wallet);
  end if;

  if p_input->>'key' is null or p_input->>'id' is null or p_input->>'version' is null then
    return '{"error":"invalid_request"}'::jsonb;
  end if;
  cmd:='date-ideas:'||(p_input->>'key')::uuid;
  request:=jsonb_build_object('action',p_action,'pair',p_pair,'id',p_input->>'id','version',p_input->>'version');
  select * into cached from burrow_command_receipts where actor_id=p_user and command_key=cmd;
  if found then
    if cached.request is distinct from request then return '{"error":"idempotency_conflict"}'::jsonb; end if;
    return cached.response;
  end if;
  select * into item from date_ideas_list where id=(p_input->>'id')::uuid
    and pair_low=lo and pair_high=hi and pair_version=p_pair;
  if not found then return '{"error":"idea_not_found"}'::jsonb; end if;
  done:=p_action='done';
  amount:=0;
  if item.version<>(p_input->>'version')::integer then return '{"error":"idea_changed"}'::jsonb; end if;
  if (item.done_at is not null)<>done then
    if done and item.rewarded_at is null then
      if not burrow_pair_economy_allowed_v1(p_user,partner) then return '{"error":"economy_not_available"}'::jsonb; end if;
      credit_low:=change_carrot_balance_v1(lo,5,'date_ideas_done','date_ideas',item.id::text,'date-ideas-done:'||item.id);
      credit_high:=change_carrot_balance_v1(hi,5,'date_ideas_done','date_ideas',item.id::text,'date-ideas-done:'||item.id);
      if credit_low->>'error' is not null or credit_high->>'error' is not null then raise exception 'date_ideas_wallet_unavailable'; end if;
      amount:=((case when p_user=lo then credit_low else credit_high end)->>'delta')::integer;
      item.rewarded_at:=stamp;
    end if;
    update date_ideas_list set done_at=case when done then stamp end,rewarded_at=item.rewarded_at,version=version+1
      where id=item.id returning * into item;
  end if;
  select jsonb_build_object('balance',carrot_balance,'version',version) into wallet from wallets where user_id=p_user;
  response:=jsonb_build_object('id',item.id,'done',item.done_at is not null,'version',item.version,'coins',amount,'wallet',wallet);
  insert into burrow_command_receipts(actor_id,command_key,request,response) values(p_user,cmd,request,response);
  return response;
exception when invalid_text_representation or numeric_value_out_of_range then return '{"error":"invalid_request"}'::jsonb;
end $$;

notify pgrst,'reload schema';
commit;
