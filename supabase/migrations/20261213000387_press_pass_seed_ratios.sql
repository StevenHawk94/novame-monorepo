-- Editorial estimates for the reviewed cards (383), not observed user preferences.
-- Preserve each existing seed total. Weigh the benefit against the other person's
-- burden, permanence, privacy and how much control is given up. IDs cross categories.
do $migration$
begin
  -- Fail closed if the benefit/cost pairs being scored have changed.
  if (select md5(string_agg(id || '|' || (content->>'benefit') || '|' || (content->>'cost'),
                            E'\n' order by id collate "C"))
      from public.press_pass_questions) is distinct from 'b3bf5bbfd404183cda2f9ad7478db8d3' then
    raise exception 'Expected reviewed Press or Pass catalog (383)';
  end if;

  with targets(id, press_pct) as (
    values
      ('1-01', 24), -- The Age Swap
      ('1-02', 39), -- The Extra Hour
      ('1-03', 22), -- First Class, Solo
      ('1-04', 17), -- The Battery Tax
      ('1-05', 46), -- The Long Weekend
      ('1-06', 63), -- Free Meals for Life
      ('1-07', 35), -- Closet Takeover
      ('1-08', 31), -- The Five-Minute Commute
      ('1-09', 42), -- The Last Bite
      ('1-10', 16), -- The Hot Side
      ('1-11', 58), -- The Snore Upgrade
      ('1-12', 52), -- The Gaming Corner
      ('1-13', 18), -- The Blink Tax
      ('1-14', 73), -- Doorbell Duty
      ('1-15', 37), -- One Bag Between Us
      ('1-16', 61), -- The Last Word
      ('1-17', 33), -- One More Episode
      ('1-18', 21), -- The Clean Half
      ('1-19', 28), -- Assisted Mode
      ('1-20', 76), -- The Little Treat
      ('1-021', 23), -- Red-Eye Transfer
      ('1-022', 44), -- The Office Door
      ('1-023', 41), -- Three Apps, No Dessert
      ('1-024', 19), -- The Soft Launch Crop
      ('1-025', 36), -- Christmas Morning Monopoly
      ('1-026', 27), -- Three Rows Back
      ('1-027', 67), -- The Cool-Off Hour
      ('1-028', 14), -- The Storage Unit
      ('1-029', 53), -- Points for You
      ('1-030', 56), -- Hoodie Heist
      ('1-031', 32), -- The Worst Wake-Up Song
      ('1-032', 38), -- Voice Notes vs. Typing
      ('1-033', 24), -- Private Relationship Status
      ('1-034', 49), -- The Party Exit
      ('1-035', 26), -- The Better Zoom View
      ('1-036', 43), -- The Souvenir Sweep
      ('1-037', 48), -- Cuddles, No Walkies
      ('1-038', 18), -- The Solo Birthday Weekend
      ('1-039', 82), -- Princess Chicken Nugget
      ('1-040', 79), -- The Monday Flight
      ('1-041', 65), -- Driveway Tetris
      ('1-042', 31), -- The Drawer Sweep
      ('1-043', 45), -- The Bathrobe Profile Pic
      ('1-044', 49), -- Finale on the Big Screen
      ('1-045', 21), -- The Good Laundry Slot
      ('1-046', 12), -- The Lost Plus-One
      ('1-047', 68), -- Opening Statement
      ('1-048', 53), -- The Lunch-Spot Commute
      ('1-049', 72), -- The Dog’s Full Name
      ('1-050', 26), -- The Whole Tray
      ('1-051', 71), -- Small-Talk Representative
      ('1-052', 32), -- Anniversary Rewrite
      ('1-053', 14), -- The Date Refund
      ('1-054', 54), -- The Sample Spokesperson
      ('1-055', 17), -- Window Open, Truck Included
      ('1-056', 31), -- First Pick of Skins
      ('1-057', 52), -- The Tax Deduction
      ('1-058', 36), -- The Shared Album Delete
      ('1-059', 25), -- The Quiet Seat
      ('1-060', 59), -- The Mug Shelf
      ('1-061', 22), -- The Vacation-Day Swap
      ('1-062', 42), -- The Permanent Plus-One
      ('1-063', 34), -- The First Shower
      ('1-064', 27), -- The Good Chair
      ('1-065', 69), -- The Movie-Night Alibi
      ('1-066', 21), -- The Small-Room Discount
      ('1-067', 48), -- Complaint on Hold
      ('1-068', 55), -- The Awkward Memory Delete
      ('1-069', 19), -- Date Night on Repeat
      ('1-070', 32), -- Snooze Transfer
      ('1-071', 39), -- The Shrinking Closet
      ('1-072', 16), -- Clocking Out Early
      ('1-073', 23), -- The Weather Outfit Swap
      ('1-074', 28), -- The Secret Ingredient
      ('1-075', 57), -- The Dinner Indecision Tax
      ('1-076', 35), -- Co-op at Double Speed
      ('1-077', 61), -- The Heel-Tap Exit
      ('1-078', 68), -- The Ten-Minute Flight
      ('1-079', 18), -- The Outtake Algorithm
      ('1-080', 65), -- The Whisper Subtitles
      ('1-081', 13), -- The Fading Polaroid
      ('1-082', 53), -- The Cuddle Override
      ('1-083', 26), -- Sunday Scaries Swap
      ('1-084', 59), -- Party Teleport
      ('1-085', 32), -- The Stolen Saturday Hour
      ('1-086', 12), -- New Shoes, Shared Blisters
      ('1-087', 38), -- The Leftover Expiration Tax
      ('1-088', 18), -- The Calm Voice Cheat
      ('1-089', 29), -- Emoji Plus-One
      ('1-090', 34), -- Dream DJ
      ('1-091', 27), -- The Shrinking Surprise
      ('1-092', 31), -- Couch Priority
      ('1-093', 14), -- The Souvenir From a Memory
      ('1-094', 22), -- Perfect Signal, Slow Partner
      ('1-095', 49), -- Snack Break Freeze
      ('1-096', 51), -- Fresh Fit, Crumpled Partner
      ('1-097', 58), -- The Late Fee
      ('1-098', 46), -- The Family Name Cheat
      ('1-099', 62), -- The Iced Coffee Upsell
      ('1-100', 73), -- Slow-Mo Disagreement
      ('1-101', 57), -- The Perfect Poker Face
      ('1-102', 75), -- The Storm-Time Cat Whisperer
      ('1-103', 44), -- The Queue Skip
      ('1-104', 26), -- The “Quick Thing” Calendar
      ('1-105', 37), -- The Rematch Button
      ('1-106', 54), -- First Anniversary, Again
      ('1-107', 42), -- The Phantom Massage
      ('1-108', 48), -- The Leftover Grudge
      ('1-109', 46), -- The 3 A.M. To-Do List
      ('1-110', 72), -- The Party Story Remix
      ('1-111', 23), -- The Permanent Photo Pose
      ('1-112', 18), -- “Talk Later” on Fast-Forward
      ('1-113', 33), -- The Blanket Tuck
      ('1-114', 64), -- The Store-Credit Refund
      ('1-115', 57), -- Small-Talk Autocomplete
      ('1-116', 21), -- The Laugh Recording
      ('1-117', 28), -- The Telepathic Refill
      ('1-118', 61), -- The One-Take Dance
      ('1-119', 42), -- The Self-Packing Suitcase
      ('1-120', 56), -- The Borrowed Punchline
      ('2-01', 59), -- The Move-In Leap
      ('2-02', 52), -- The 6 A.M. Dog Walk
      ('2-03', 39), -- Their Dream Game Room
      ('2-04', 63), -- The Quiet Weekend Morning
      ('2-05', 28), -- The Best-Friend Trip
      ('2-06', 69), -- Their Four-Day Week
      ('2-07', 54), -- Home for the Holidays
      ('2-08', 44), -- The Freezing Plus-One
      ('2-09', 57), -- The Couch Trade
      ('2-10', 67), -- Pre-Coffee Pancakes
      ('2-11', 83), -- The Cat Gets the Bed
      ('2-12', 72), -- The Parking Spot Gift
      ('2-13', 62), -- Passenger-Seat DJ
      ('2-14', 71), -- The Mascot Date
      ('2-15', 78), -- The Weekend-Only Year
      ('2-16', 36), -- Their Summer With Friends
      ('2-17', 56), -- The 5 A.M. Airport Run
      ('2-18', 42), -- Awkward Call Duty
      ('2-19', 86), -- The Birthday Dessert Duet
      ('2-20', 64), -- Their Day Off
      ('2-021', 84), -- The Keys Were in My Pocket
      ('2-022', 58), -- The Garlic Bread Cry Pic
      ('2-023', 69), -- The Photo Booth Strip
      ('2-024', 61), -- The Early Flight Together
      ('2-025', 51), -- Their Sunday Alone
      ('2-026', 22), -- The Brunch Bailout
      ('2-027', 74), -- The Sibling Weekend
      ('2-028', 49), -- The Sunny Room
      ('2-029', 63), -- The Late Pickup
      ('2-030', 66), -- The Funny Outfit Cameo
      ('2-031', 38), -- Dinner With the Host’s Dog
      ('2-032', 54), -- The July Hoodie
      ('2-033', 79), -- Back to the Tutorial
      ('2-034', 52), -- Midnight Puppy Duty
      ('2-035', 44), -- The Hobby Fund
      ('2-036', 61), -- The Favorite Sweater Loan
      ('2-037', 81), -- The No-Interruptions Coffee
      ('2-038', 88), -- The Unposted Trip
      ('2-039', 68), -- One Last Night on the Floor
      ('2-040', 42), -- The One-Day Birthday Visit
      ('2-041', 76), -- The Weekly Evening Off
      ('2-042', 37), -- The Sunday Donut Line
      ('2-043', 58), -- Leaving Before Pie
      ('2-044', 55), -- The Nap Couch
      ('2-045', 74), -- Saturday Shift, New Job
      ('2-046', 67), -- The Front-Camera Rehearsal
      ('2-047', 79), -- The Team Spot
      ('2-048', 82), -- Coffee on the Front Steps
      ('2-049', 46), -- The Midnight Game Run
      ('2-050', 73), -- One Sleeping Bag, One Dog
      ('2-051', 49), -- The Heirloom Table
      ('2-052', 78), -- The Matching Turtleneck
      ('2-053', 71), -- Deleting the Receipts
      ('2-054', 76), -- The Meet-Cute Podcast
      ('2-055', 51), -- The First-Night Jacket
      ('2-056', 47), -- The Flexible Ticket
      ('2-057', 57), -- Opening Night Pickup
      ('2-058', 82), -- The Family Recipe
      ('2-059', 73), -- The Birthday Dinner Swap
      ('2-060', 61), -- The Reunion Ticket
      ('2-061', 66), -- The Shower Apology
      ('2-062', 62), -- The Overthinking Shift
      ('2-063', 34), -- The First Hand Hold
      ('2-064', 43), -- Saved You a Seat
      ('2-065', 68), -- The Neon “I Told You So”
      ('2-066', 19), -- The First “I Love You” Replay
      ('2-067', 84), -- The Serious Talk
      ('2-068', 57), -- The Honest Text Bubble
      ('2-069', 51), -- Dinner With the Old You
      ('2-070', 64), -- The Comeback Do-Over
      ('2-071', 75), -- The Surprise Behind the Scenes
      ('2-072', 32), -- The Gift Reopen
      ('2-073', 69), -- The Breathing Break
      ('2-074', 83), -- The Secret Compliment
      ('2-075', 21), -- The Trip Photo Trade
      ('2-076', 77), -- The Hangry Subtitles
      ('2-077', 38), -- The Group Chat Photo Swap
      ('2-078', 81), -- Falling for Them in 4K
      ('2-079', 85), -- The “Hug Me” Hoodie
      ('2-080', 43), -- One More Old Sunday
      ('2-081', 31), -- The Wait Transfer
      ('2-082', 24), -- The Early Alarm Swap
      ('2-083', 63), -- Their Version of Tidy
      ('2-084', 46), -- The Embarrassing Icebreaker
      ('2-085', 89), -- The Talking Dog’s Receipts
      ('2-086', 84), -- The Party Reset
      ('2-087', 28), -- The Matching Outfit Magic
      ('2-088', 37), -- The Workday Shortcut
      ('2-089', 76), -- A Taste of Childhood
      ('2-090', 71), -- The Rain-Cloud Transfer
      ('2-091', 69), -- The Viral Outtake
      ('2-092', 91), -- Heartbeat Notifications
      ('2-093', 46), -- The Borrowed Long Weekend
      ('2-094', 79), -- The Inside-Out Redo
      ('2-095', 86), -- The Laugh Reel
      ('2-096', 62), -- The Honest “I’m Fine”
      ('2-097', 74), -- Pocket Pet
      ('2-098', 54), -- The Snack Comeback
      ('2-099', 68), -- Family Praise Hotline
      ('2-100', 35), -- The Closet That Eats the Bed
      ('2-101', 57), -- Double Booked, Literally
      ('2-102', 26), -- The Blister Transfer
      ('2-103', 73), -- The Sleep Presentation
      ('2-104', 84), -- The Long-Distance Squeeze
      ('2-105', 42), -- Frozen Last Five Minutes
      ('2-106', 39), -- The Video Tag Transfer
      ('2-107', 81), -- The Date-Night Snow Globe
      ('2-108', 75), -- The Key Receipt
      ('2-109', 69), -- The “I Miss You” Alert
      ('2-110', 48), -- The Numb Hand Hold
      ('2-111', 65), -- Dream Notes
      ('2-112', 72), -- Their Perfect Friends’ Night
      ('2-113', 38), -- The Scuff Transfer
      ('2-114', 63), -- The Game Skill Swap
      ('2-115', 71), -- The Comfort Bottle
      ('2-116', 41), -- The Fight Rewind
      ('2-117', 47), -- The Voice Note Alarm
      ('2-118', 68), -- The Date Replay Receipt
      ('2-119', 44), -- The Dinner Summon
      ('2-120', 87), -- The Door Into Your Place
      ('3-01', 79), -- Dream House, Surprise Neighbors
      ('3-02', 36), -- The Separate-Bed Deal
      ('3-03', 21), -- The Group Chat Verdict
      ('3-04', 51), -- The Fry Truce
      ('3-05', 64), -- Sixty Seconds Each
      ('3-06', 42), -- The Ten-Second Text
      ('3-08', 33), -- Tomorrow, Half as Long
      ('3-09', 83), -- Five Years Earlier
      ('3-10', 72), -- First Impression Replay
      ('3-11', 48), -- The 8 A.M. Cleanup
      ('3-12', 71), -- The Same Takeout Order
      ('3-13', 87), -- The Tiny Bathroom
      ('3-14', 77), -- The Phone-Free Day
      ('3-15', 18), -- The Anniversary Shoot
      ('3-16', 24), -- One Month, Six Apart
      ('3-17', 67), -- Same-Side Seating
      ('3-18', 92), -- The Sock Dispute
      ('3-19', 59), -- Fridays Are Yours
      ('3-20', 86), -- The Uncut Highlight Reel
      ('4-02', 26), -- Ten Seconds vs. Ten Minutes
      ('3-021', 62), -- The Far-From-Home Move
      ('3-022', 84), -- The Grocery-Store Picnic Era
      ('3-023', 68), -- The Weekly Reset
      ('3-024', 74), -- The Shared Work Call Room
      ('3-025', 63), -- Back to the Same Hostel
      ('3-026', 41), -- Dishwasher for Two, Table for One
      ('3-027', 32), -- Breakfast Is Date Night
      ('3-028', 43), -- The Five-Pan Takeout Dupe
      ('3-029', 29), -- The Group Vacation Room
      ('3-030', 49), -- Christmas on the Road
      ('3-031', 51), -- The Weekend-Only Schedule
      ('3-032', 72), -- The Raw Footage Cut
      ('3-033', 69), -- The Thrift Swap
      ('3-034', 81), -- The Two-Pet Package
      ('3-035', 47), -- Front Row, Far Apart
      ('3-036', 64), -- The Sunday Trade
      ('3-037', 83), -- Monthly Hellos and Goodbyes
      ('3-038', 76), -- The Midnight Spending Rule
      ('3-039', 54), -- The Sunday Complaint Note
      ('3-040', 82), -- The Shared Phone Bill
      ('3-041', 23), -- The Furniture Time Capsule
      ('3-042', 46), -- The Thin-Wall Hangout
      ('3-043', 53), -- The Two-Duvet Rule
      ('3-044', 61), -- The Freezer Date Prep
      ('3-045', 64), -- The Merged Group Chat
      ('3-046', 51), -- The Midnight Family Feast
      ('3-047', 43), -- The Ninety-Minute Carpool
      ('3-048', 57), -- The Portfolio Dip
      ('3-049', 86), -- One Packing Cube
      ('3-050', 62), -- The Saturday Yard Shift
      ('3-051', 69), -- The 9 A.M. Private Screening
      ('3-052', 55), -- Tuesday Date Night
      ('3-053', 78), -- The One-Shelf Move
      ('3-054', 76), -- The Car Calendar
      ('3-055', 46), -- The Chore Receipts
      ('3-056', 73), -- The Camera Roll Sort
      ('3-057', 82), -- The First-Date Outfit
      ('3-058', 51), -- The Fourth-Floor View
      ('3-059', 66), -- The Two-Bed Hotel Room
      ('3-060', 28), -- The 7 A.M. Bakery Deal
      ('3-061', 73), -- The Cabin Bunk Bed Lottery
      ('3-062', 61), -- The Traveling Anniversary
      ('3-063', 74), -- Four Days, Ten Hours
      ('3-064', 65), -- The Old Phone Montage
      ('3-065', 72), -- The Slow Pet Introduction
      ('3-066', 49), -- The Six-to-Eight Rule
      ('3-067', 58), -- The Pet Jury
      ('3-068', 77), -- The Flirting Drafts
      ('3-069', 81), -- Dinner Inside the Photo
      ('3-070', 45), -- Shared Dreams, Shared Jet Lag
      ('3-071', 54), -- The Craving Blender
      ('3-072', 66), -- The Tenth-Birthday Dessert
      ('3-073', 91), -- The Breakfast Nap
      ('3-074', 64), -- The Joke Dimmer
      ('3-075', 82), -- The Never-Ending Night
      ('3-076', 87), -- The Compliment Jar
      ('3-077', 31), -- The Family Joke Decoder
      ('3-078', 46), -- Middle School Double Date
      ('3-079', 67), -- Through Their Eyes
      ('3-080', 27), -- The Shared “Let’s Sync”
      ('3-081', 71), -- The Teen Dream Fits
      ('3-082', 92), -- The Talking Pet Day
      ('3-083', 69), -- Co-op Dialogue Lock
      ('3-084', 59), -- Pass the Ache
      ('3-085', 54), -- “I’m Fine” in Subtitles
      ('3-086', 81), -- One Conversation Offline
      ('3-087', 83), -- The First Week Uncut
      ('3-088', 89), -- The Screen Hug
      ('3-089', 93), -- The Apartment’s Excuse Boxes
      ('3-090', 38), -- Dinner With the Cook
      ('3-091', 84), -- The Childhood Alarm
      ('3-092', 78), -- The Pep Talk Broadcast
      ('3-093', 88), -- The Empty Bonus Saturday
      ('3-094', 68), -- The Date-Night Scoreboard
      ('3-095', 86), -- The Family Side Comments
      ('3-096', 79), -- The Surprise Story Circle
      ('3-097', 36), -- A Stranger’s Commentary
      ('3-098', 74), -- Five Seconds to Clock In
      ('3-099', 57), -- The Anniversary Outfit Archive
      ('3-100', 72), -- The Pet Mood Report
      ('3-101', 77), -- Rewrite the Finale
      ('3-102', 92), -- The Giggle Hug
      ('3-103', 84), -- The Room Reset
      ('3-104', 56), -- The Voice Note Aftermath
      ('3-105', 91), -- The Almost-Love Map
      ('3-106', 87), -- One Bed Until Sunrise
      ('3-107', 73), -- The Room for Space
      ('3-108', 59), -- Dinner for Two, One Order
      ('3-109', 36), -- The Locked Cuddle
      ('3-110', 69), -- The Apology Preview
      ('3-111', 31), -- The Holiday Swap
      ('3-112', 72), -- The Original Line
      ('3-113', 82), -- The Talking Recipe Book
      ('3-114', 71), -- The Mandatory Compliments Party
      ('3-115', 64), -- Your Relationship, the Sitcom
      ('3-116', 74), -- The Couple Arcade Game
      ('3-117', 62), -- The Split-Screen Fight
      ('3-118', 27), -- The Lost Hour
      ('3-119', 79), -- First-Date Coffee
      ('3-120', 68), -- The Month-Long Call
      ('3-07', 46), -- Closet First Dibs
      ('4-01', 39), -- Tone Captions
      ('4-03', 64), -- The Thermostat Deal
      ('4-04', 61), -- The Free Date Pass
      ('4-05', 57), -- The Candid Post
      ('4-06', 69), -- Teleport on Their Schedule
      ('4-07', 84), -- The Mystery First Dance
      ('4-08', 67), -- The Hoodie Caption
      ('4-09', 52), -- The Living Room Reveal
      ('4-10', 47), -- The First Haircut
      ('4-11', 57), -- The Booked Day Off
      ('4-12', 72), -- Road Trip Snack Draft
      ('4-13', 79), -- The Birthday Menu
      ('4-14', 73), -- The Outfit Reveal
      ('4-15', 85), -- The Old Screenshot Folder
      ('4-16', 36), -- Ghostwritten Captions
      ('4-17', 64), -- VIP, Their Set List
      ('4-18', 81), -- The Pet Portrait Pick
      ('4-19', 78), -- The Dinner Veto
      ('4-20', 76), -- The Matching Sneaker Pick
      ('4-021', 63), -- The 48-Hour Trip
      ('4-022', 74), -- The Worst-Date Do-Over
      ('4-023', 58), -- The Almost Profile Pic
      ('4-024', 89), -- The Meet-Cute Comic
      ('4-025', 53), -- The No-Unpacking Move
      ('4-026', 61), -- A Table for Whoever
      ('4-027', 57), -- Sleeping In, Their Call
      ('4-028', 68), -- The Surprise Guest List
      ('4-029', 49), -- The Family Exit Time
      ('4-030', 51), -- The Headshot Pick
      ('4-031', 84), -- The Cabin Reel
      ('4-032', 64), -- The Meet-the-Friends Fit
      ('4-033', 86), -- The Pet’s Name Tag
      ('4-034', 78), -- The Ticket Giveaway
      ('4-035', 42), -- The Subscription Purge
      ('4-036', 55), -- The Calendar Lock
      ('4-037', 59), -- The Last Song Signal
      ('4-038', 68), -- The Argument Bookmark
      ('4-039', 43), -- The Voice Note Ringtone
      ('4-040', 67), -- Early-Days Wall Art
      ('4-041', 56), -- The Leftover Verdict
      ('4-042', 81), -- The Pet-Name Lunch Bag
      ('4-043', 87), -- The Hotel Room Pick
      ('4-044', 74), -- The Trophy Inscription
      ('4-045', 61), -- The “From Both of Us” Gift
      ('4-046', 65), -- The Mystery Introduction
      ('4-047', 63), -- The Anniversary Caption Cut
      ('4-048', 56), -- The Designer Fit and Shoes
      ('4-049', 84), -- The Pet Portrait Pose
      ('4-050', 69), -- The Birthday Cake Photo
      ('4-051', 86), -- The Souvenir Envelope
      ('4-052', 73), -- The Last Ride Home
      ('4-053', 42), -- The Target Check-In
      ('4-054', 89), -- The Truce Sticker
      ('4-055', 74), -- The Karaoke Alias
      ('4-056', 71), -- The Anniversary Song Pick
      ('4-057', 28), -- The One-Hour Apartment Tour
      ('4-058', 81), -- The Cookie Box Share
      ('4-059', 57), -- The Roommate Pick
      ('4-060', 45), -- The Family Seating Chart
      ('4-061', 46), -- The Couple Video Commentary
      ('4-062', 66), -- The Upgrade They Pick
      ('4-063', 54), -- The Unheard Undo
      ('4-064', 48), -- The Recovered DM
      ('4-065', 85), -- The Mystery Memory Door
      ('4-066', 77), -- The Last Extra Hour
      ('4-067', 88), -- The Room They Summon
      ('4-068', 72), -- The One-Meal Spell
      ('4-069', 61), -- The Two Borrowed Hours
      ('4-070', 39), -- The Conversation Remote
      ('4-071', 47), -- The Chosen Do-Over
      ('4-072', 84), -- The Forever Refill
      ('4-073', 69), -- The Family Dinner Skip
      ('4-074', 54), -- The Unused Lines
      ('4-075', 78), -- The Frozen Photo Frame
      ('4-076', 86), -- The One-Hour Workweek
      ('4-077', 56), -- The TV Character Closet
      ('4-078', 64), -- The Pet Secret Swap
      ('4-079', 71), -- The Chore Co-op
      ('4-080', 76), -- The Sore Muscle Budget
      ('4-081', 52), -- The Word You Almost Said
      ('4-082', 89), -- The First-Crush Cliffhanger
      ('4-083', 68), -- The Memory Perfume
      ('4-084', 38), -- The Borrowed Point of View
      ('4-085', 48), -- One Temperature Forever
      ('4-086', 47), -- The Midnight Encore
      ('4-087', 87), -- Dibs on the Extra Sleep
      ('4-088', 62), -- The First Kiss Reset
      ('4-089', 78), -- Ten Years From Now
      ('4-090', 69), -- The Useful Gift Box
      ('4-091', 81), -- A Message From Future Family
      ('4-092', 52), -- The First Impression Guest Star
      ('4-093', 86), -- The Memory Director’s Cut
      ('4-094', 27), -- The Workday Fast-Forward
      ('4-095', 75), -- The Magic Closet Dress Code
      ('4-096', 88), -- The Pet Reenactment
      ('4-097', 73), -- The Game-World Ticket
      ('4-098', 89), -- The Hug Menu
      ('4-099', 34), -- The Petty Receipt
      ('4-100', 76), -- The Falling-in-Love Replay
      ('4-101', 79), -- The Song From That Day
      ('4-102', 23), -- The Extra Breakfast Trade
      ('4-103', 85), -- The Chore Announcer
      ('4-104', 41), -- The Snack Takeover
      ('4-105', 62), -- The Dream Casting Call
      ('4-106', 91), -- The Love Highlight Reel
      ('4-107', 79), -- The Future Letter
      ('4-108', 71), -- The Thing You Threw Away
      ('4-109', 83), -- The Family Dinner Time Warp
      ('4-110', 65), -- The Binding Group Chat Invite
      ('4-111', 39), -- The Deleted Ending Screening
      ('4-112', 33), -- The Muted Meeting Transcript
      ('4-113', 81), -- The Permanent Inside-Joke Patch
      ('4-114', 75), -- The Pet’s Eye View
      ('4-115', 44), -- The Midgame Spoiler
      ('4-116', 64), -- The Blush Warning
      ('4-117', 53), -- The Argument Soundtrack
      ('4-118', 84), -- The Unsent Notes Exchange
      ('4-119', 59), -- The First-Date Bonus Line
      ('4-120', 72)  -- The Goodbye Teleport
  ), allocation as (
    select q.id, q.seed_press + q.seed_pass as total,
           ((q.seed_press + q.seed_pass) * t.press_pct + 50) / 100 as presses
    from public.press_pass_questions q join targets t using (id)
  )
  update public.press_pass_questions q
     set seed_press = a.presses, seed_pass = a.total - a.presses
    from allocation a
   where q.id = a.id and q.seed_press <> a.presses;
end
$migration$;
