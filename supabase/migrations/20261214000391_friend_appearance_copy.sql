-- Only edit reviewed strings. Never reroll a gift, revise an open visit,
-- or change the options/weights/points behind any existing answer ID.
begin;
create temp table friend_copy (
  id text, path text[], previous text not null, revised text not null,
  primary key (id,path)
) on commit drop;
insert into friend_copy values
  ('AR-01', '{scene}', 'A butterfly opens its wings just beyond the reach of Mr Aardvark’s eyes.', 'A butterfly flutters past Mr Aardvark’s framed specimen and lands on his nose.'),
  ('AR-01', '{lines,1}', 'There’s something orange and black on the end of my nose. Would you identify it for me?', 'I can just make out orange and black. Would you identify my visitor for me?'),
  ('AR-P06', '{lines,0}', 'I sat still for so long a beetle started climbing my boot.', 'I sat still for so long a beetle started climbing my notebook.'),
  ('AR-P06', '{choices,0,reaction,0}', 'There’s a lovely view from the second lace.', 'There’s a lovely view from page twelve.'),
  ('AR-V16', '{scene}', 'Arlo finds a party hat on your shelf and puts it on, very seriously.', 'Arlo tests his surprise face in the window. Twice.'),
  ('BC-01', '{scene}', 'Miss Groundhog wakes up mid-wave as a red alarm clock rings.', 'A whole shelf of alarm clocks goes off. Miss Groundhog wakes up mid-wave.'),
  ('BC-01', '{choices,0,reaction,0}', 'I dreamed I was conducting an orchestra. That red one had a solo.', 'I dreamed I was conducting an orchestra. The loud one had a solo.'),
  ('BC-01', '{choices,1,reaction,0}', 'I’m going the other way. Take the red one. Thirty-six. Progress.', 'I’m going the other way. Take one home. Thirty-six. Progress.'),
  ('BC-09', '{choices,1,reaction,0}', 'There! That’s his train. Oh, my hat’s on backward.', 'There! That’s his train. Oh, I’m waving at the engine.'),
  ('BC-P12', '{lines,0}', 'I tried to time another hug. My partner quietly turned my watch around on my wrist.', 'I tried to time another hug. My partner quietly turned my watch facedown.'),
  ('BC-P12', '{choices,0,reaction,0}', 'He even did up the clasp. Very thorough.', 'He even started humming so I couldn’t hear it tick.'),
  ('BC-P21', '{lines,0}', 'I wore my top hat to bed to save time this morning. I have some results to report.', 'I set my alarm ten minutes early to get a head start. I have some results to report.'),
  ('BC-P21', '{choices,0,reaction,0}', 'Four seconds, minus twenty minutes reshaping the brim.', 'I gained ten minutes. Spent eleven deciding whether to get up.'),
  ('BC-P21', '{choices,1,label}', 'How’s the pillow?', 'And the alarm?'),
  ('BC-P21', '{choices,1,reaction,0}', 'Impressed. Quite literally.', 'Still ringing. I thought we’d agreed to take the morning off.'),
  ('BC-V01', '{scene}', 'Biscuit pops up through your floor wearing two watches, one on each wrist.', 'Biscuit pops up through your floor and checks her gold watch.'),
  ('BC-V01', '{lines,0}', 'Hi! One''s my time, one''s Pip''s time. What time is it there? Oh, right, here. Quiz!', 'Hi! It’s noon here, four hours later for Pip. Wait, did I count twice? Quiz time!'),
  ('BC-V09', '{scene}', 'Biscuit points at a pale flower in a photo, then checks both her watches.', 'Biscuit points at a pale flower in a photo, then checks the time.'),
  ('BC-V12', '{scene}', 'Biscuit checks both watches, then softly hums a lullaby.', 'Biscuit checks her watch, then softly hums a lullaby.'),
  ('BR-01', '{scene}', 'Mr Bear turns out one pocket. A shower of crumbs follows.', 'Mr Bear takes a bite of a cookie. A shower of crumbs follows.'),
  ('BR-01', '{lines,1}', 'If I say “last one,” I mean on the shelf. There’s a whole situation in my pockets.', 'If I say “last one,” I mean on the shelf. I’ve got a whole box right here.'),
  ('BR-01', '{choices,0,label}', 'What’s in the other one?', 'What’s in the box?'),
  ('BR-01', '{choices,1,reaction,0}', 'Oh, a connoisseur! That’s where all the good salt lives.', 'Oh, a connoisseur! That’s where all the chocolate chips hide.'),
  ('BR-06', '{choices,2,reaction,0}', 'The guy with the crumb pockets, baby!', 'Me! I’ve got a little spoon just for crumbs.'),
  ('BR-10', '{choices,2,reaction,0}', 'I’m gonna tuck that sentence in my pocket. The clean one.', 'Could you say that again? I want to remember exactly how it sounds.'),
  ('BR-P02', '{lines,1}', 'Then I heard a crinkle. From inside my own pocket.', 'Then I heard a crinkle. Right under my pillow.'),
  ('BR-P02', '{choices,0,label}', 'Step away from the pocket.', 'Step away from the bed.'),
  ('BR-P02', '{choices,0,reaction,0}', 'I’m trying! It keeps coming with me!', 'I’m trying! The cookies keep calling me back!'),
  ('BR-P11', '{choices,1,label}', 'Check your pockets.', 'Check the snack drawer.'),
  ('BR-V01', '{scene}', 'Bruno ducks through your door in a tiny knitted hat, holding a jar of honey like a trophy.', 'Bruno ducks through your door with a cookie halfway to his mouth.'),
  ('BR-V01', '{lines,0}', 'Hi hi! Clover made me this hat. I cried. Anyway, quiz! Big feelings. Big hugs.', 'Hi hi! Clover saved me the last cookie. I cried. Anyway, quiz! Big feelings. Big hugs.'),
  ('DC-01', '{scene}', 'Mrs Badger drapes a checkered jacket over a spare chair.', 'Mrs Badger pulls out a chair. Steam curls up from her mug.'),
  ('DC-P05', '{lines,0}', 'My new apron has so many pockets I lost a teaspoon for an entire shift.', 'I lost a teaspoon in the tip jar for an entire shift.'),
  ('DC-P05', '{choices,0,reaction,0}', 'Three tips, a button, and a very warm mint.', 'Three coins, a button, and a very sticky mint.'),
  ('DC-P05', '{choices,1,label}', 'Try a little dance.', 'Give the jar a shake.'),
  ('DC-V04', '{lines,0}', 'Oh, dear, this cost more than my hat. Spice question.', 'Oh, dear, this cost more than my best teapot. Spice question.'),
  ('DL-07', '{scene}', 'Mr Armadillo’s apron covers most of the bench.', 'Mr Armadillo spreads a cloth over most of the workbench.'),
  ('DL-P07', '{lines,0}', 'My friend drew a little face on my apron pocket. Every time I bend over it frowns.', 'My friend drew a face on my toolbox. Every time I lift the lid, it yawns.'),
  ('DL-P07', '{choices,0,label}', 'Stand up straight.', 'Let it nap.'),
  ('DL-P07', '{choices,0,reaction,0}', 'It’s smiling. Sneaky.', 'I shut the lid. Now I think I hear snoring.'),
  ('FN-07', '{scene}', 'Mr Frog flattens the collar of his bright shirt.', 'Mr Frog takes a deep breath. For once, he starts in a whisper.'),
  ('FN-10', '{choices,0,reaction,0}', 'Even put a slice of lime in my pocket in case we felt fancy.', 'Even brought a slice of lime in case we felt fancy.'),
  ('FN-P02', '{lines,1}', 'My shirt changes color too, apparently.', 'The ceiling changes color too, apparently.'),
  ('FN-P02', '{choices,1,label}', 'Looks good on you.', 'Nice ceiling.'),
  ('FN-P05', '{choices,0,reaction,0}', 'You’re right. I just tried to put a straw in my hat.', 'You’re right. I just tried to put a straw in the cash register.'),
  ('FN-P06', '{choices,1,reaction,0}', 'You first. I like these shoes.', 'You first. I just mopped.'),
  ('FN-P13', '{choices,0,reaction,0}', 'So my pants have three? Oh no. I need a diagram.', 'Then how many does a fork have? Oh no. I need a diagram.'),
  ('FN-V06', '{scene}', 'Fenn wraps a scarf around his neck and shivers dramatically.', 'Fenn touches a cold window and shivers dramatically.'),
  ('HZ-01', '{scene}', 'An apple rolls out of Miss Squirrel’s straw hat.', 'Miss Squirrel holds out a shiny red apple and peers behind you.'),
  ('HZ-01', '{choices,1,label}', 'What’s in the hat now?', 'What else have you got?'),
  ('HZ-01', '{choices,2,reaction,0}', 'You’re good. My partner always loses it at the hat part.', 'You’re good. My partner always cracks up when I start checking the trees.'),
  ('HZ-P01', '{lines,0}', 'I put up a “Pick Your Own” sign. First customer picked my hat.', 'I put up a “Pick Your Own” sign. First customer picked the sign.'),
  ('HZ-P01', '{choices,0,reaction,0}', 'Handwoven! I almost charged extra.', 'Hand-painted! I almost charged extra.'),
  ('HZ-P06', '{lines,0}', 'My straw hat sprouted. There’s a little green shoot poking out of the brim.', 'A seed sprouted in my picnic basket. There’s a tiny green shoot peeking out.'),
  ('HZ-P06', '{choices,0,reaction,0}', 'I did. My left ear’s still wet.', 'I did. Lunch is a little soggy now.'),
  ('HZ-P09', '{lines,0}', 'I keep an emergency pear in my straw hat. Someone’s put a little seat belt on it.', 'I keep an emergency pear in my bike basket. Someone’s put a little seat belt on it.'),
  ('JN-02', '{choices,2,label}', 'What’s the outfit?', 'What’s the plan?'),
  ('JN-02', '{choices,2,reaction,0}', 'Silk scarf, little bag, emotional stability. Still looking for the last one.', 'Buy peaches. Smile. Stay calm. Still working on the last one.'),
  ('JN-04', '{choices,0,reaction,0}', 'On me. Under the coat. Don’t make a face.', 'On the chair beside my bed. Don’t make a face.'),
  ('JN-10', '{lines,0}', 'I went out in my favorite scarf today. Didn’t check if my ex would be there.', 'I went to the market today. Didn’t check if my ex would be there.'),
  ('JN-10', '{choices,0,label}', 'In silk?', 'Just milk?'),
  ('JN-10', '{choices,0,reaction,0}', 'Of course. It was whole milk.', 'And peaches. I do have a reputation.'),
  ('JN-P01', '{lines,0}', 'A breeze took my beret clean off.', 'A breeze snatched my shopping list.'),
  ('JN-P01', '{choices,1,reaction,0}', 'Naturally. Lost the hat again.', 'Naturally. Lost the list again.'),
  ('JN-P03', '{lines,0}', 'I wore a chef’s hat to a potluck and everyone handed me things to chop.', 'I said “Yes, chef” at a potluck and everyone handed me things to chop.'),
  ('JN-P03', '{choices,0,label}', 'You did dress for the job.', 'You sounded qualified.'),
  ('JN-P03', '{choices,0,reaction,0}', 'I brought a store-bought pie. The hat was aspirational.', 'I brought a store-bought pie. I was quoting television.'),
  ('JN-P06', '{lines,0}', 'My scarf got caught in a revolving door. I made the full turn with it.', 'My bag got caught in a revolving door. I made the full turn with it.'),
  ('JN-P06', '{choices,1,reaction,0}', 'My pride needs steaming. The rest of me is fine.', 'My pride’s a little dizzy. The rest of me is fine.'),
  ('JN-P08', '{lines,0}', 'I tried dressing in all beige. Nobody recognized me until I sneezed.', 'I tried leaving a party quietly. Nobody noticed until I sneezed.'),
  ('JN-P08', '{choices,1,label}', 'Did you like going incognito?', 'Did you get away?'),
  ('JN-P08', '{choices,1,reaction,0}', 'Loved it. Returned something without getting talked into a belt.', 'Eventually. I had to say goodbye to the host three more times.'),
  ('JN-P12', '{lines,0}', 'I wore my ex’s old hoodie out today. Someone asked where I got it.', 'Someone asked where I got that old hoodie of my ex’s.'),
  ('JN-P15', '{choices,1,reaction,0}', 'Exactly. Give the back of the dress a storyline.', 'Exactly. Give the audience one last surprise.'),
  ('JN-P21', '{lines,0}', 'I put on a wizard hat and three people asked me to fix their love lives.', 'I put a wizard hat in my shop window and three people asked me to fix their love lives.'),
  ('JN-V01', '{scene}', 'Juniper strolls in wearing sunglasses indoors, holding a family-size bag of chips.', 'Juniper strolls in with a family-size bag of chips. She keeps it just out of reach.'),
  ('JN-V09', '{scene}', 'Juniper puts a hand on her chest, then quickly pretends she''s adjusting her scarf.', 'Juniper puts a hand on her chest, then quickly points at the clock.'),
  ('KK-01', '{scene}', 'Mr Meerkat’s sticker-covered suitcase rattles in time with his footsteps.', 'Something in Mr Meerkat’s backpack rattles in time with his footsteps.'),
  ('KK-01', '{choices,2,label}', 'Shake the suitcase.', 'Shake the backpack.'),
  ('KK-07', '{scene}', 'Mr Meerkat sits on a packed suitcase, goggles resting in his lap.', 'Mr Meerkat goes quiet for a moment, looking down at a little painted horse.'),
  ('KK-07', '{choices,2,label}', 'Sit beside Mr Meerkat.', 'Stay beside Mr Meerkat.'),
  ('MM-01', '{scene}', 'A yellow helmet pokes through the dirt between your feet.', 'A headlamp glints between your feet. Up pops a red hat.'),
  ('MM-04', '{choices,0,reaction,0}', 'Yeah. Took it home in the good pocket.', 'Yeah. Carried it home in both hands.'),
  ('MM-P06', '{lines,0}', 'My wife sewed another pocket on my overalls. Said it’s for things that aren’t rocks.', 'My wife gave me a little box. Said it’s for things that aren’t rocks.'),
  ('MM-V03', '{scene}', 'A worm pokes out of your plant pot. Mr Mole tips his hat to it.', 'A worm pokes out of your plant pot. Mr Mole gives it a solemn nod.'),
  ('OS-P04', '{lines,0}', 'My glasses slip off when I bend over tiny screws. So now I look up at the screws.', 'I dropped a tiny screw. I can see it perfectly if I lie flat on the floor.'),
  ('OS-P04', '{choices,0,label}', 'Upside down?', 'Under the workbench?'),
  ('OS-P04', '{choices,0,reaction,0}', 'Under the workbench. Rather restful down here.', 'Yes. Rather restful down here.'),
  ('OS-P04', '{choices,1,reaction,0}', 'The glasses, please. The screws have already made their escape.', 'The light, please. The screw’s making a run for it.'),
  ('PK-V11', '{scene}', 'Pickles hides her hands in her sleeves when you mention Basil.', 'Pickles suddenly takes a great interest in her little plant when you mention Basil.'),
  ('RU-P01', '{lines,0}', 'A star fell into my hood. I spent half the evening looking for the light switch.', 'A star fell into my snow globe. I spent half the evening looking for the light switch.'),
  ('RU-P01', '{choices,0,reaction,0}', 'It’s on my collar now. It seemed to like the view.', 'It’s still in there. It seems to like the view.'),
  ('RU-P05', '{lines,0}', 'My cloak keeps collecting burrs. I’ve decided to call them constellations.', 'My tail keeps collecting burrs. I’ve decided to call them constellations.'),
  ('RU-P05', '{choices,1,reaction,0}', 'Careful of the star pin. It bites when startled.', 'Careful with the little one. It bites when startled.'),
  ('RU-P12', '{choices,1,reaction,0}', 'I tripped on my cloak. Very powerful spell.', 'I tripped over my own feet. Very powerful spell.'),
  ('RU-P15', '{choices,0,reaction,0}', 'Because I had my hood over my eyes the first time.', 'Because I sneezed the first time and missed the whole thing.'),
  ('TB-03', '{scene}', 'Mr Tortoise sets his cane beside a three-toed print in stone.', 'Mr Tortoise traces a three-toed print in stone.'),
  ('TB-07', '{scene}', 'Mr Tortoise rests his glasses on the unopened envelope.', 'Mr Tortoise rests a claw on the unopened envelope.'),
  ('TB-P02', '{lines,0}', 'I’ve misplaced my glasses. The museum looks rather soft and romantic today.', 'The museum windows have fogged up. The garden looks rather soft and romantic today.'),
  ('TB-P02', '{choices,0,label}', 'On your forehead.', 'Wipe the glass.'),
  ('TB-P02', '{choices,0,reaction,0}', 'Ah. There goes the romance. There’s dust everywhere.', 'Ah. There goes the romance. There are weeds everywhere.'),
  ('TB-P06', '{lines,0}', 'My cane sank into the riverbank. When I pulled it out, a tiny crab was hanging on.', 'I dipped a stick in the river. When I pulled it out, a tiny crab was hanging on.'),
  ('TW-P05', '{lines,0}', 'The guy I’m dating works at the berry stand. He said my apron smells like home. I nearly put it in a little frame.', 'The guy I’m dating works at the berry stand. He said my candle smells like home. I nearly melted.'),
  ('TW-P05', '{choices,0,label}', 'What about washing it?', 'What scent was it?'),
  ('TW-P05', '{choices,0,reaction,0}', 'I know. I stood by the sink for a long time.', 'Strawberry. I’ve been smiling at the label all morning.'),
  ('TW-P05', '{choices,1,reaction,0}', '“You can borrow it.” Then I had to stand on a stool to tie it.', '“You can take it home.” Then I gave him the whole box.'),
  ('TW-P21', '{lines,0}', 'I wore a bow to bed. Woke up gift-wrapped in my own tail.', 'I dreamed I was wrapping presents. Woke up gift-wrapped in my own tail.');

do $review$
declare
  edit record;
  current_text text;
begin
  for edit in select * from friend_copy order by id,path loop
    if edit.id like '%-V%' then
      select content #>> edit.path into current_text
        from public.friend_visit_questions_v2 where id=edit.id for update;
    else
      select content #>> edit.path into current_text
        from public.adventure_dialogues_v2 where id=edit.id for update;
    end if;
    if current_text is null or current_text not in (edit.previous,edit.revised) then
      raise exception 'Unexpected text in % at %',edit.id,edit.path;
    end if;
    if current_text=edit.revised then continue; end if;
    if edit.id like '%-V%' then
      update public.friend_visit_questions_v2
        set content=jsonb_set(content,edit.path,to_jsonb(edit.revised),false)
        where id=edit.id;
    else
      update public.adventure_dialogues_v2
        set content=jsonb_set(content,edit.path,to_jsonb(edit.revised),false)
        where id=edit.id;
    end if;
  end loop;
end $review$;

-- Update only as-yet unbound V4 previews. The rest of each reservation,
-- including its gift, treasure and friend, remains untouched.
update public.adventure_encounter_plans p
set snapshot=jsonb_set(p.snapshot,'{dialogue}',d.content,false)
from public.adventure_dialogues_v2 d
where p.status='reserved' and p.adventure_id is null
  and p.dialogue_id=d.id and p.snapshot #>> '{dialogue,id}'=d.id
  and exists (select 1 from friend_copy e where e.id=d.id)
  and p.snapshot->'dialogue' is distinct from d.content;
commit;
