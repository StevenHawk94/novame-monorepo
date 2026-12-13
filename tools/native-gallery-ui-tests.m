#import <XCTest/XCTest.h>
@interface Probe:XCTestCase @end
@implementation Probe
- (void)enterName:(NSString *)value inApp:(XCUIApplication *)app {
 XCUIElement *input=app.textFields[@"Name"];[input tap];
 XCTAssertTrue([app.keyboards.firstMatch waitForExistenceWithTimeout:5]);
 // XCTest bulk key synthesis dropped early keys even before navigation.
 // Send each physical key with XCTest's own event-completion/idle handshake.
 for(NSUInteger i=0;i<value.length;i++)[input typeText:[value substringWithRange:NSMakeRange(i,1)]];
 XCTAssertEqualObjects(input.value,value);
}
- (void)saveScreen:(NSString *)name {
 XCTAttachment *shot=[XCTAttachment attachmentWithScreenshot:XCUIScreen.mainScreen.screenshot];
 shot.name=name;shot.lifetime=XCTAttachmentLifetimeKeepAlways;[self addAttachment:shot];
}
- (void)testPhotoSpecialDates {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"special"];[app launch];
 XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:50]);
 [app.buttons[@"Gallery options"] tap];
 XCTAssertTrue([app.buttons[@"Add Special Date"] waitForExistenceWithTimeout:5]);
 [app.buttons[@"Add Special Date"] tap];
 XCTAssertTrue([app.buttons[@"Edit Saved Dates"] waitForExistenceWithTimeout:5]);
 [app.buttons[@"Close special date"] tap];
 XCTAssertTrue([app.buttons[@"Anniversary, 2025-08-19"].firstMatch waitForExistenceWithTimeout:10]);
 [app.buttons[@"Anniversary, 2025-08-19"].firstMatch tap];
 XCTAssertTrue([app.buttons[@"Edit Date"] waitForExistenceWithTimeout:6]);
 [app.buttons[@"Edit Date"] tap];
 XCTAssertTrue([app.buttons[@"Your birthday · 1990-06-12"] waitForExistenceWithTimeout:5]);
 XCTAssertTrue(app.buttons[@"Partner’s birthday · 1993-04-09"].exists);
 [self saveScreen:@"photo-special-dates"];
 [app.buttons[@"Your birthday · 1990-06-12"] tap];
 XCTAssertTrue([app.staticTexts[@"1990-06-12"] waitForExistenceWithTimeout:6]);
 [app.buttons[@"Edit Date"] tap];
 [app.buttons[@"Partner’s birthday · 1993-04-09"] tap];
 XCTAssertTrue([app.staticTexts[@"1993-04-09"] waitForExistenceWithTimeout:6]);
 [app.buttons[@"Edit Date"] tap];
 [app.buttons[@"Anniversary · 2010-08-19"] tap];
 XCTAssertTrue([app.staticTexts[@"2010-08-19"] waitForExistenceWithTimeout:6]);
 [app.buttons[@"Edit Date"] tap];[app.buttons[@"Cancel"] tap];
 XCTAssertTrue(app.staticTexts[@"2010-08-19"].exists);
 [app.buttons[@"Edit Date"] tap];[app.buttons[@"First Date · 2024-05-17"] tap];
 XCTAssertTrue([app.staticTexts[@"2024-05-17"] waitForExistenceWithTimeout:6]);
 XCTAssertTrue(app.staticTexts[@"First Date"].exists);
 [self saveScreen:@"custom-date-applied"];
}
- (void)testGalleryEditing {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"portraits"];[app launch];
 XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:50]);
 [self saveScreen:@"portrait-wall"];
 XCTAssertTrue([app.buttons[@"2025-01-01"].firstMatch waitForExistenceWithTimeout:10]);
 [app.buttons[@"2025-01-01"].firstMatch tap];
 XCTAssertTrue([app.buttons[@"Adjust Photo"] waitForExistenceWithTimeout:5]);
 [self saveScreen:@"framed"];
 [app.buttons[@"Change Frame"] tap];
 [self saveScreen:@"after-change"];
 XCTAssertTrue([app.buttons[@"1:1"] waitForExistenceWithTimeout:10]);
 [app.buttons[@"1:1"] tap];
 [self saveScreen:@"ratios"];
 [app.buttons[@"Save"] tap];
 XCTAssertTrue([app.buttons[@"Save"] waitForNonExistenceWithTimeout:5]);
 XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:5]);
 XCTAssertTrue([app.buttons[@"2025-01-01"].firstMatch waitForExistenceWithTimeout:10]);
 [app.buttons[@"2025-01-01"].firstMatch tap];
 XCTAssertTrue([app.buttons[@"Adjust Photo"] waitForExistenceWithTimeout:4]);
 [app.buttons[@"Adjust Photo"] tap];
 XCTAssertTrue([app.buttons[@"Reset"] waitForExistenceWithTimeout:4]);
 [app.buttons[@"Reset"] tap];[app.buttons[@"Cancel"] tap];
 [app.buttons[@"Edit Date"] tap];
 [app.buttons[@"Choose another date"] tap];
 XCTAssertTrue([app.buttons[@"Done"] waitForExistenceWithTimeout:6]);
 [self saveScreen:@"photo-date"];
 XCUIElement *month=[[app.pickerWheels matchingPredicate:[NSPredicate predicateWithFormat:@"value CONTAINS %@ OR value == %@",@"月",@"January"]] firstMatch];
 XCTAssertTrue(month.exists);
 [month adjustToPickerWheelValue:[month.value containsString:@"月"]?@"2月":@"February"];
 [app.buttons[@"Done"] tap];
 XCTAssertTrue([app.staticTexts[@"2025-02-01"] waitForExistenceWithTimeout:6]);
 [self saveScreen:@"after-day"];
 XCTAssertTrue([app.buttons[@"Delete"] waitForExistenceWithTimeout:6]);
 [app.buttons[@"Delete"] tap];
 XCTAssertTrue(app.staticTexts[@"Delete this photo?"].exists);
 [app.buttons[@"Delete"] tap];
 XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:6]);
 XCTAssertTrue([app.buttons[@"Delete"] waitForNonExistenceWithTimeout:6]);
 [self saveScreen:@"after-hide"];
}
- (void)testGallery {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"paired"];[app launch];
 XCUIElement *menu=app.buttons[@"Gallery options"];
 XCTAssertTrue([menu waitForExistenceWithTimeout:30]);
 [menu tap];
 XCTAssertTrue([app.buttons[@"Add Special Date"] waitForExistenceWithTimeout:8]);
 XCTAssertTrue(app.buttons[@"Bulk upload photos"].exists);
 XCTAssertEqualWithAccuracy(app.buttons[@"Bulk upload photos"].frame.size.height,app.buttons[@"Add Special Date"].frame.size.height,1);[self saveScreen:@"gallery-menu"];
 [app.buttons[@"Add Special Date"] tap];
 XCTAssertTrue([app.textFields[@"Name"] waitForExistenceWithTimeout:8]);
 XCTAssertTrue(app.buttons[@"Edit Saved Dates"].exists);[self saveScreen:@"gallery-add-anniversary"];
 [app.buttons[@"Add Special Date"] tap];
 XCTAssertTrue([app.staticTexts[@"Enter a valid date and a name of up to 15 characters."] waitForExistenceWithTimeout:6]);
 [[app coordinateWithNormalizedOffset:CGVectorMake(.05,.14)] tap];
 XCUIElement *frame=app.buttons[@"Anniversary, 2025-08-19"].firstMatch;
 if(!frame.exists)frame=[[app descendantsMatchingType:XCUIElementTypeAny] matchingIdentifier:@"Anniversary, 2025-08-19"].firstMatch;
 XCTAssertTrue(frame.exists); [self saveScreen:@"gallery-portraits"];
 [frame tap];XCTAssertTrue([app.buttons[@"Close"] waitForExistenceWithTimeout:6]);XCTAssertFalse(app.buttons[@"Hide from my gallery"].exists);[self saveScreen:@"gallery-detail"];[app.buttons[@"Close"] tap];
 [app.scrollViews.firstMatch swipeLeft];[app.scrollViews.firstMatch swipeRight];
 XCTAssertTrue(menu.exists); [self saveScreen:@"gallery-wall"];
}
- (void)testBulkOpensLibrary {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"paired"];[app launch];
 XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:30]);
 [app.buttons[@"Gallery options"] tap];[app.buttons[@"Bulk upload photos"] tap];
 XCUIElement *cancel=app.buttons[@"Cancel"];
 if(![cancel waitForExistenceWithTimeout:8])cancel=app.buttons[@"取消"];
 XCTAssertTrue([cancel waitForExistenceWithTimeout:5]);[self saveScreen:@"gallery-system-library"];[cancel tap];
 XCTAssertTrue(app.buttons[@"Gallery options"].exists);
}
- (void)testColorsAndEdit {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"paired"];[app launch];
 XCTAssertTrue([app.buttons[@"Gallery colors"] waitForExistenceWithTimeout:30]);
 XCTAssertLessThan(CGRectGetMinX(app.buttons[@"Gallery options"].frame)-CGRectGetMaxX(app.buttons[@"Gallery colors"].frame),8);
 [app.buttons[@"Gallery colors"] tap];
 XCTAssertTrue([app.buttons[@"Ruby"] waitForExistenceWithTimeout:8]);
 XCTAssertEqualWithAccuracy(CGRectGetMinY(app.buttons[@"Ruby"].frame),CGRectGetMinY(app.buttons[@"Coast"].frame),1);
 for(NSString *color in @[@"Forest",@"Midnight",@"Peach",@"Coast",@"Ruby"]){
  XCTAssertTrue([app.buttons[color] waitForExistenceWithTimeout:5]);[app.buttons[color] tap];
  XCTAssertTrue(app.buttons[color].selected);[self saveScreen:color];
 }
 [[app coordinateWithNormalizedOffset:CGVectorMake(.05,.4)] tap];
 [app.buttons[@"Gallery options"] tap];[app.buttons[@"Add Special Date"] tap];
 [self enterName:@"First trip" inApp:app];
 XCTAssertEqualObjects(app.textFields[@"Name"].value,@"First trip");
 [app.buttons[@"Edit Saved Dates"] tap];
 [app.buttons[@"Back to dates"] tap];
 XCTAssertEqualObjects(app.textFields[@"Name"].value,@"First trip");
 [app.buttons[@"Edit Saved Dates"] tap];
 [self saveScreen:@"gallery-saved-dates"];
 XCUIElement *existing=app.buttons[@"Anniversary · 2010-08-19"];
 XCTAssertTrue([existing waitForExistenceWithTimeout:5]);[existing tap];
 XCTAssertFalse(app.textFields[@"Name"].exists);[self saveScreen:@"gallery-edit-anniversary"];
 [app.buttons[@"Date"] tap];XCTAssertTrue(app.pickerWheels.count>0);
 [app.buttons[@"Cancel"] tap];
 [app.buttons[@"Date"] tap];[app.buttons[@"Done"] tap];[app.buttons[@"Save Changes"] tap];
 XCTAssertTrue([app.staticTexts[@"Saved Dates"] waitForExistenceWithTimeout:5]);
 [app.buttons[@"Close special date"] tap];
 XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:5]);
}
- (void)testAnniversaryRoundTrip {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"paired"];[app launch];
 XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:30]);
 [app.buttons[@"Gallery options"] tap];[app.buttons[@"Add Special Date"] tap];
 [self enterName:@"First trip" inApp:app];
 XCTAssertEqualObjects(app.textFields[@"Name"].value,@"First trip");
 [app.buttons[@"Date"] tap];[app.buttons[@"Done"] tap];
 [app.buttons[@"Edit Saved Dates"] tap];
 [app.buttons[@"Set birthdays & anniversary"] tap];
 XCTAssertTrue(app.buttons[@"Your birthday"].exists);XCTAssertTrue(app.buttons[@"Partner’s birthday"].exists);
 [app.buttons[@"Your anniversary"] tap];[app.buttons[@"Cancel"] tap];
 [app.buttons[@"Save Dates"] tap];XCTAssertTrue([app.staticTexts[@"Saved Dates"] waitForExistenceWithTimeout:5]);
 [app.buttons[@"Back to dates"] tap];
 XCTAssertEqualObjects(app.textFields[@"Name"].value,@"First trip");
 [app.buttons[@"Add Special Date"] tap];XCTAssertTrue([app.buttons[@"Gallery options"] waitForExistenceWithTimeout:5]);
 [app.buttons[@"Gallery options"] tap];[app.buttons[@"Add Special Date"] tap];[app.buttons[@"Edit Saved Dates"] tap];
 XCUIElement *trip=[app.buttons matchingPredicate:[NSPredicate predicateWithFormat:@"label BEGINSWITH %@",@"First trip ·"]].firstMatch;
 XCTAssertTrue([trip waitForExistenceWithTimeout:5]);[trip tap];
 XCTAssertEqualObjects(app.textFields[@"Name"].value,@"First trip");
 [app.buttons[@"Save Changes"] tap];XCTAssertTrue([app.staticTexts[@"Saved Dates"] waitForExistenceWithTimeout:5]);
 [self saveScreen:@"gallery-dates-round-trip"];
}
- (void)testVisitorPan {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"paired"];[app launch];
 XCUIElement *bubble=app.staticTexts[@"Cute!"].firstMatch;
 XCTAssertTrue([bubble waitForExistenceWithTimeout:30]);
 // The first accessibility tree may be ready behind the native launch cover.
 [NSThread sleepForTimeInterval:0.6];
 CGRect original=bubble.frame;
 XCTAssertGreaterThan(original.size.width,0);
 [self saveScreen:@"visitor-center"];
 XCUICoordinate *start=[app coordinateWithNormalizedOffset:CGVectorMake(.72,.55)];
 XCUICoordinate *edge=[app coordinateWithNormalizedOffset:CGVectorMake(.49,.55)];
 [start pressForDuration:.1 thenDragToCoordinate:edge withVelocity:XCUIGestureVelocitySlow thenHoldForDuration:.3];
 [self saveScreen:@"visitor-edge"];
 CGRect nearEdge=bubble.frame;
 XCTAssertLessThan(CGRectGetMidX(nearEdge),CGRectGetMidX(original)-app.frame.size.width*.12);
 XCTAssertEqualWithAccuracy(nearEdge.size.width,original.size.width,1);
 [edge pressForDuration:.1 thenDragToCoordinate:start withVelocity:XCUIGestureVelocitySlow thenHoldForDuration:.3];
 [self saveScreen:@"visitor-return"];
 XCTAssertEqualWithAccuracy(bubble.frame.size.width,original.size.width,1);
}
- (void)testStaggeredWall {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"paired"];[app launch];
 XCUIElementQuery *frames=[app descendantsMatchingType:XCUIElementTypeButton];
 XCUIElementQuery *special=[frames matchingIdentifier:@"Anniversary, 2025-08-19"];
 XCTAssertTrue([special.firstMatch waitForExistenceWithTimeout:30]);
 XCUIElement *first=nil,*second=nil;
 for(XCUIElement *entry in special.allElementsBoundByIndex)if(entry.hittable){first=entry;break;}
 for(XCUIElement *entry in [frames matchingIdentifier:@"2025-01-01"].allElementsBoundByIndex)if(entry.hittable&&CGRectGetMinX(entry.frame)>CGRectGetMidX(first.frame)){second=entry;break;}
 XCTAssertNotNil(first);XCTAssertNotNil(second);
 XCTAssertLessThan(CGRectGetMidX(first.frame),CGRectGetMidX(second.frame));
 XCTAssertGreaterThan(CGRectGetHeight(first.frame),CGRectGetHeight(second.frame));
 [self saveScreen:@"gallery-portraits"];
 [app.scrollViews.firstMatch swipeLeft];
 BOOL hasLowerFrame=NO;
 for(XCUIElement *entry in [frames matchingIdentifier:@"2025-01-01"].allElementsBoundByIndex){
  if(entry.hittable && CGRectGetMinY(entry.frame)>CGRectGetHeight(app.frame)*.42){hasLowerFrame=YES;break;}
 }
 XCTAssertTrue(hasLowerFrame);
 [self saveScreen:@"gallery-mixed"];
 XCUIElement *wall=app.scrollViews.firstMatch;
 [[wall coordinateWithNormalizedOffset:CGVectorMake(.8,.55)] pressForDuration:.1 thenDragToCoordinate:[wall coordinateWithNormalizedOffset:CGVectorMake(.55,.55)]];
 [self saveScreen:@"gallery-floor-between-pages"];
}
- (void)testSoloFirstVisit {
 XCUIApplication *app=[[XCUIApplication alloc] initWithBundleIdentifier:@"com.novame.galleryqa"];
 app.launchArguments=@[@"-GalleryProbeCase",@"solo"];[app launch];
 XCTAssertTrue([app.staticTexts[@"Our Special Dates"] waitForExistenceWithTimeout:20]);
 XCTAssertFalse(app.buttons[@"Upload your first photo"].exists);
 for (NSString *field in @[@"Your anniversary",@"Your birthday",@"Partner’s birthday"]){
   [app.buttons[field] tap];[app.buttons[@"Done"] tap];
 }
 [app.buttons[@"Save Dates"] tap];

 XCTAssertTrue([app.buttons[@"Upload your first photo"] waitForExistenceWithTimeout:10]);
 XCTAssertTrue(app.staticTexts[@"All the photos you share in the app will display here."].exists);
 XCTAssertFalse(app.staticTexts[@"Precious!"].exists); [self saveScreen:@"gallery-empty"];
 [app.buttons[@"Upload your first photo"] tap];
 XCTAssertFalse(app.staticTexts[@"A memory on the wall"].exists);
 XCUIElement *cancel=app.buttons[@"Cancel"];
 if(![cancel waitForExistenceWithTimeout:5])cancel=app.buttons[@"取消"];
 XCTAssertTrue([cancel waitForExistenceWithTimeout:5]);[cancel tap];
 XCTAssertTrue([app.buttons[@"Upload your first photo"] waitForExistenceWithTimeout:5]);
 XCTAssertFalse(app.staticTexts[@"A memory on the wall"].exists);
 [app.buttons[@"Gallery colors"] tap];[app.buttons[@"Coast"] tap];
 [app.buttons[@"Gallery colors"] tap];XCTAssertTrue(app.buttons[@"Ruby"].selected);
 [[app coordinateWithNormalizedOffset:CGVectorMake(.05,.4)] tap];
 [app.buttons[@"Gallery options"] tap]; XCTAssertTrue([app.buttons[@"Bulk upload photos"] waitForExistenceWithTimeout:5]);
}
@end
