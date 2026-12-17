import { BurrowBackButton } from './burrow-back-button';
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Platform, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ScreenOverlay } from '@/components/ui/screen-overlay';
import { storage } from '@/lib/storage';
import { kMomentsVisibility } from '@/shared/storage/keys';
import { Pressable } from '@/components/ui/feedback-pressable';
import { Image } from './burrow-image';
import { router, type Href } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MajorUpdateBootstrap } from '@/lib/app-major-update-api';
import { BURROW_BACKGROUNDS } from '@/lib/burrow-art-assets';
import { historyDayLabel, mergeHistory, type HistoryRow } from '@/lib/burrow-history';
import { deviceTimezone } from '@/lib/burrow-local-day';
import { momentsCache } from '@/lib/moments-cache';
import { momentDescription, momentKind, momentLocalDate, projectOwnRecaps } from '@/lib/burrow-moments-model';
import { BURROW_MOMENT_ICONS } from '@/lib/burrow-ui-assets';
import { ITEM_IMAGES } from '@/lib/item-images.g';
import { TAP_DAY_IMAGES } from '@/lib/tap-day-images.g';
import { orderedTapDayItems } from '@/lib/tap-day-display-order';
import { markBurrowUpdatesSeen } from '@/lib/burrow-attention';
import { useAdventureJournalJobs } from '@/lib/adventure-journal-jobs';
import { momentsScope } from '@/lib/moments-cache-state';
import { JournalPhoto, useMomentPhotos } from './journal-photo';
import { MoodFace } from './mood-picker';
import { emotionFor } from '@/lib/emotion-palettes';
import {UserAvatar} from '@/components/ui/user-avatar';

type Filter = 'all' | 'you' | 'partner';
type EventRow = Extract<HistoryRow, { event_type: string }>;
const timeFormatters = new Map<string,Intl.DateTimeFormat>();

function timeLabel(value: string, timezone: string) {
  try {
    if(!timeFormatters.has(timezone)) {
      if(timeFormatters.size>=4)timeFormatters.clear();
      timeFormatters.set(timezone,new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: timezone }));
    }
    return timeFormatters.get(timezone)!.format(new Date(value));
  }
  catch { return ''; }
}

const visibilityOptions = [
  ['all', 'All moments'],
  ['recaps', 'Daily recaps'],
  ['activity', 'Burrow activity'],
] as const;
type Visibility = typeof visibilityOptions[number][0];

function MomentsVisibilityDialog({value,onSave,onClose}:{
  value:Visibility;onSave:(value:Visibility)=>void;onClose:()=>void;
}) {
  const [selected,setSelected] = useState(value);
  return <ScreenOverlay onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
    <View style={styles.dialogShade}>
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose}/>
      <View style={styles.dialog} accessibilityViewIsModal onAccessibilityEscape={onClose}>
        <Text accessibilityRole="header" style={styles.dialogTitle}>What would you like to see?</Text>
        {visibilityOptions.map(([mode,label]) => <Pressable key={mode} accessibilityRole="radio"
          accessibilityState={{checked:selected===mode}} style={[styles.visibilityOption, selected===mode&&styles.visibilitySelected]}
          onPress={()=>setSelected(mode)}>
          {selected===mode&&<View style={styles.visibilityDot}/>}
          <Text style={styles.visibilityLabel}>{label}</Text>
        </Pressable>)}
        <Pressable accessibilityRole="button" style={styles.visibilitySave} onPress={()=>onSave(selected)}>
          <Text style={styles.visibilitySaveText}>Save</Text>
        </Pressable>
      </View>
    </View>
  </ScreenOverlay>;
}

function MomentAvatar({ person,otherUserId }: { person: MajorUpdateBootstrap['profile'] | MajorUpdateBootstrap['partner'];otherUserId?:string }) {
  return <UserAvatar userId={person?.id} otherUserId={otherUserId} name={person?.display_name} avatarUrl={person?.avatar_url} isDefaultAvatar={person?.is_default_avatar} size={38}/>;
}

const MomentCard = memo(function MomentCard({ row, data, timezone, photoUri }: { photoUri?:string; row: EventRow; data: MajorUpdateBootstrap; timezone: string }) {
  const kind = momentKind(row)!;
  const me = row.actor_id === data.profile.id;
  const person = me ? data.profile : data.partner;
  // Record bodies are already permission-filtered by bootstrap/history. Never
  // fetch a private record or message just to expand an informational event.
  const description = row.event_type === 'adventure_record_saved' && row.record
    ? row.record.body : momentDescription(row, data.profile.id, data.partner?.display_name?.trim() || 'Your person',data.catalog,Platform?.OS === 'android' ? 'Our Memories' : undefined);
  const journal=row.event_type==='adventure_record_saved';
  // Photo recaps carry their selections on the authorized record. Older event
  // summaries may omit the subtype even when the full record is available.
  const items = useMemo(() => orderedTapDayItems(journal ? row.record?.items ?? [] : []), [journal, row.record?.items]);
  const hasDescription = !!description.trim();
  const mood=journal?emotionFor(row.record?.mood):undefined;
  const selections = items.length > 0 && <View style={styles.items}><View style={styles.itemFlow}>{items.map(item => {
    // Use the same complete map as the picker, including all five people.
    // Keep the base map only as a compatibility fallback for historical IDs.
    const source = TAP_DAY_IMAGES[item.itemId] ?? ITEM_IMAGES[item.itemId];
    return <View key={item.itemId} style={styles.item} accessible accessibilityRole="text" accessibilityLabel={item.label}>
      <View style={styles.itemSeparator} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text accessible={false} style={styles.itemDot}>•</Text>
      </View>
      {source ? <Image source={source} contentFit="contain" style={styles.itemImage} accessible={false} />
        : <Text accessible={false} style={styles.itemFallback}>✦</Text>}
      <Text style={styles.itemLabel}>{item.label}</Text>
    </View>;
  })}</View></View>;
  const [displayedPhoto,setDisplayedPhoto] = useState<string>();
  const waitingForDisplay = !me && !!photoUri && displayedPhoto!==photoUri;
  return <View style={[styles.momentRow,waitingForDisplay&&{opacity:0}]} accessibilityElementsHidden={waitingForDisplay}
    importantForAccessibility={waitingForDisplay?'no-hide-descendants':'auto'}>
    <Image source={BURROW_MOMENT_ICONS[kind]} contentFit="contain" style={styles.eventIcon} accessibilityLabel={`${kind} icon`} />
    <View style={styles.eventCard}>
      <View style={styles.eventHeader}>
        <Text style={styles.time}>{timeLabel(row.created_at, timezone).toUpperCase()}</Text>
        {mood&&<View accessible accessibilityLabel={mood.name} style={styles.mood}>
          <Text style={[styles.moodName,{color:mood.liquid[0]}]}>{mood.name}</Text>
          <MoodFace mood={mood} size={26}/>
        </View>}
      </View>
      <View style={[styles.eventBody,(items.length>0||journal)&&styles.eventBodyWithItems]}>
        <View style={styles.avatar}><MomentAvatar key={person?.id ?? 'unknown'} person={person} otherUserId={me?data.partner?.id:data.profile.id}/></View>
        <View style={[styles.eventTextColumn,journal&&{paddingTop:hasDescription?(38-21)/2:(38-26)/2}]}>
          {hasDescription && <Text style={styles.description}>{description}</Text>}
          {selections}
          {journal && row.record?.photoId && <JournalPhoto owner={data.profile.id} id={row.record.photoId} preparedUri={photoUri} onDisplay={me?undefined:()=>setDisplayedPhoto(photoUri)}/>}
        </View>
      </View>
    </View>
  </View>;
},(a,b)=>a.photoUri===b.photoUri&&a.row===b.row&&a.timezone===b.timezone&&a.data.profile===b.data.profile&&a.data.partner===b.data.partner&&a.data.catalog===b.data.catalog);

/** Only persisted completion events enter this timeline; opening an activity never does. */
export function MomentsTimeline({ data }: { data: MajorUpdateBootstrap }) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [filter, setFilter] = useState<Filter>('all');
  const visibilityKey=kMomentsVisibility.keyFor(data.profile.id);
  const [visibility,setVisibility]=useState<Visibility>(()=>{
    const saved=storage.getString(visibilityKey);
    return saved==='recaps'||saved==='activity'?saved:'all';
  });
  const [showVisibility,setShowVisibility]=useState(false);
  const {page:networkPage,loading,refreshing:manualRefreshing,error}=useSyncExternalStore(momentsCache.subscribe,
    ()=>momentsCache.read(data),()=>momentsCache.read(data));
  // Already-received files and rows can be browsed offline. This read is display-only.
  const archiveScope=momentsScope(data);
  const [offline,setOffline]=useState<{scope:string;page:NonNullable<typeof networkPage>}|null>(null);
  const firstLocal=useMemo(()=>networkPage?null:momentsCache.localDisplay(data),[networkPage,data]);
  const page=networkPage??(firstLocal&&offline?.scope===archiveScope?offline.page:firstLocal);
  // The API's day buckets can use a different timezone from the viewer.
  const [, refreshClock] = useState(0);
  useEffect(() => {
    if (!focused) return;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      refreshClock(value => value + 1);
      const midnight = new Date();
      midnight.setHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(1, midnight.getTime() - Date.now()));
    };
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
      else clearTimeout(timer);
    });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [focused]);
  const timezone = deviceTimezone() ?? data.profile.timezone_name ?? page?.timezone ?? 'UTC';
  const today = momentLocalDate(new Date().toISOString(), timezone);
  const normalized=useRef({timezone:'',rows:new Map<string,{source:MajorUpdateBootstrap['moments'][number];row:HistoryRow}>()});
  const bootstrapRows = useMemo<HistoryRow[]>(() => {
    const before=normalized.current;
    const next=new Map<string,{source:MajorUpdateBootstrap['moments'][number];row:HistoryRow}>();
    const rows=data.moments.map(source=>{
      const cached=before.timezone===timezone?before.rows.get(source.id):undefined;
      const row: HistoryRow=cached?.source===source?cached.row:{...source,localDate:momentLocalDate(source.created_at,timezone)};
      if (row !== cached?.row && source.event_type==='adventure_record_saved' && (source.actor_id!==data.profile.id || row.record===null))
        delete row.record; // Partner publication always uses the authorization-filtered history response.
      next.set(source.id,{source,row});return row;
    });
    normalized.current={timezone,rows:next};return rows;
  }, [data.moments, data.profile.id, timezone]);

  // The global sync owner prepares this cache even before this screen mounts.
  // Focus only acknowledges the reminder; it never initiates a history read.
  const load = (more:boolean) => {
    if(more&&!networkPage&&page?.next){
      const next=momentsCache.localDisplay(data,page.next);
      if(next)setOffline({scope:archiveScope,page:{...next,rows:mergeHistory(page.rows,next.rows)}});
      return;
    }
    return more?momentsCache.more(data):momentsCache.refresh(data);
  };

  // Bootstrap contains lightweight event summaries, not the authorized record
  // bodies/items. History must win for matching IDs (including record:null);
  // otherwise the summary erases the user's journal on every bootstrap update.
  const historyRows = useMemo(() => {
    if (!page || page.timezone === timezone) return page?.rows;
    return page.rows.map(row => {
      const localDate = momentLocalDate(row.created_at, timezone);
      return localDate === row.localDate ? row : { ...row, localDate };
    });
  }, [page, timezone]);
  const jobs = useAdventureJournalJobs(), scope = momentsScope(data);
  const rows = useMemo(() => projectOwnRecaps(historyRows ? mergeHistory(bootstrapRows, historyRows) : bootstrapRows,
    jobs, data.profile.id, scope, timezone, today), [bootstrapRows, historyRows, jobs, data.profile.id, scope, timezone, today]);
  const photoIds = useMemo(() => rows.flatMap(row => row.record?.photoId ? [row.record.photoId] : []), [rows]);
  const photoUri = useMomentPhotos(data.profile.id, scope, photoIds, focused);
  const preparedRows = useMemo(() => rows.filter(row => {
    if (!('event_type' in row) || row.event_type !== 'adventure_record_saved') return true;
    // Undefined is a lightweight event. Explicit null is the authorized activity-only result.
    return row.record !== undefined && (!row.record?.photoId || !!photoUri(row.record.photoId));
  }), [rows, photoUri]);
  const readyHistoryIds=useMemo(()=>{
    const displayed=new Set(preparedRows.map(row=>row.id));
    return page?.rows.filter(row=>displayed.has(row.id)).map(row=>`${row.id}:${row.created_at}`)??[];
  },[preparedRows,page]);
  useEffect(()=>{
    if(focused&&networkPage)markBurrowUpdatesSeen(data,'moments',readyHistoryIds);
  },[focused,data,networkPage,readyHistoryIds]);
  const visible = useMemo(()=>{
    const gameSessions = new Set<string>();
    return preparedRows.filter((row): row is EventRow => {
    if (!('event_type' in row) || !momentKind(row)) return false;
    const isRecap = row.event_type === 'adventure_record_saved';
    if (visibility !== 'all' && isRecap !== (visibility === 'recaps')) return false;
    if (filter !== 'all' && (row.actor_id === data.profile.id) !== (filter === 'you')) return false;
    // Completion creates one row per player so personal filters work; the
    // shared All timeline should show the game itself only once.
    if (filter === 'all' && row.event_type === 'game_played' && row.reference_id) {
      if (gameSessions.has(row.reference_id)) return false;
      gameSessions.add(row.reference_id);
    }
    return true;
    });
  },[preparedRows,filter,visibility,data.profile.id]);
  const groups = useMemo(()=>{
  const sections: { day: string; data: EventRow[] }[] = [];
  for (const row of visible) {
    const last = sections[sections.length - 1];
    if (last?.day === row.localDate) last.data.push(row);
    else sections.push({ day: row.localDate, data: [row] });
  }
  return sections;
  },[visible]);

  return <View style={styles.root}>
    <Image source={BURROW_BACKGROUNDS.common} contentFit="cover" style={StyleSheet.absoluteFillObject} pointerEvents="none" />
    <View style={[StyleSheet.absoluteFillObject, styles.tint]} pointerEvents="none" />
    <View style={{flex: 1, paddingTop: insets.top + 16}}>
      <View style={styles.header}>
        <BurrowBackButton light accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.navigate('/(main)/(tabs)' as Href)} />
        <View pointerEvents="none" style={styles.titleLayer}>
          <Text accessibilityRole="header" style={styles.title} numberOfLines={1} adjustsFontSizeToFit>Moments</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Filter moments" style={styles.headerAction}
          onPress={()=>setShowVisibility(true)}>
          <Feather name="more-vertical" size={26} color="#FFF9F2"/>
        </Pressable>
      </View>
      <View style={styles.panel}>
        <View style={styles.filterBar}>
          <View style={styles.filters}>{(['all', 'you', 'partner'] as const).filter(value => value !== 'partner' || !!data.partner).map(value =>
            <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: filter === value }} onPress={() => setFilter(value)}
              style={[styles.filter, filter === value && styles.filterActive]}>
              <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>{value === 'all' ? 'All' : value === 'you' ? 'You' : data.partner?.display_name?.split(' ')[0] || 'Partner'}</Text>
            </Pressable>)}</View>
        </View>
        <SectionList<EventRow, { day: string; data: EventRow[] }> style={styles.scroll}
          sections={groups} keyExtractor={row => row.id}
          initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7} stickySectionHeadersEnabled={false}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 20) }}
          refreshControl={<RefreshControl refreshing={manualRefreshing} onRefresh={() => void load(false)} tintColor="#704630" />}
          renderSectionHeader={({ section }) => <View style={styles.virtualSection}><Text accessibilityRole="header" style={styles.day}>{historyDayLabel(section.day, today).toUpperCase()}</Text></View>}
          renderItem={({ item }) => <View style={styles.virtualRow}><View pointerEvents="none" style={styles.virtualLine} /><MomentCard key={item.record?.photoId??item.id} row={item} data={data} timezone={timezone} photoUri={item.record?.photoId ? photoUri(item.record.photoId) : undefined} /></View>}

          ListFooterComponent={<View style={styles.footer}>
            {!visible.length && <View style={styles.empty}><Text style={styles.emptyTitle}>{visibility==='recaps'?'No daily recaps yet':visibility==='activity'?'No Burrow activity yet':'Little moments will live here'}</Text>{visibility==='all'&&<Text style={styles.emptyCopy}>Both of your activities will appear on this timeline</Text>}</View>}
            {error && <Pressable onPress={() => void load(false)} style={styles.retry}><Text style={styles.retryText}>Couldn’t refresh moments · Tap to retry</Text></Pressable>}
            {page?.hasMore && !loading && <Pressable accessibilityRole="button" onPress={() => void load(true)} style={styles.more}><Text style={styles.moreText}>More moments</Text></Pressable>}
          </View>}
        />
      </View>
    </View>
    {showVisibility&&<MomentsVisibilityDialog value={visibility} onClose={()=>setShowVisibility(false)}
      onSave={value=>{storage.set(visibilityKey,value);setVisibility(value);setShowVisibility(false);}}/>}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#4D291B' }, scroll: { flex: 1 }, tint: { backgroundColor: '#27130D91' },
  header: { minHeight: 44, paddingHorizontal: 18, marginBottom: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleLayer: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  title: { maxWidth: '60%', textAlign: 'center', color: '#FFF', fontSize: 28, fontWeight: '900' },
  headerAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dialogShade: { flex: 1, backgroundColor: '#000B', alignItems: 'center', justifyContent: 'center', padding: 25 },
  dialog: { width: '100%', maxWidth: 425, backgroundColor: '#FBF6ED', borderRadius: 26, paddingHorizontal: 16,
    paddingTop: 32, paddingBottom: 26, gap: 11 },
  dialogTitle: { color: '#20140E', textAlign: 'center', fontSize: 20, fontWeight: '800', marginBottom: 14 },
  visibilityOption: { minHeight: 46, backgroundColor: '#FFF', borderRadius: 12, borderWidth: 1.5, borderColor: 'transparent',
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 34, paddingVertical: 8 },
  visibilitySelected: { borderColor: '#FFB934' },
  visibilityDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: '#FFC548', position: 'absolute', left: 17 },
  visibilityLabel: { fontSize: 16, textAlign: 'center', color: '#20140E' },
  visibilitySave: { backgroundColor: '#55311E', minHeight: 52, borderRadius: 8, marginTop: 8,
    alignItems: 'center', justifyContent: 'center' },
  visibilitySaveText: { color: '#FFF9F2', fontSize: 17, fontWeight: '800' },
  panel: { flex: 1, marginHorizontal: 5, borderTopLeftRadius: 23, borderTopRightRadius: 23, overflow: 'hidden', backgroundColor: '#FFF8ED' },
  filterBar: { paddingHorizontal: 17, paddingTop: 16, paddingBottom: 24 },
  footer: { paddingHorizontal: 17, paddingTop: 16, paddingBottom: 24, gap: 16 },
  filters: { flexDirection: 'row', borderWidth: 1, borderColor: '#E4D3C3', borderRadius: 28, backgroundColor: '#F7EFE6', padding: 2, minHeight: 48 },
  virtualSection: { paddingHorizontal: 17, paddingTop: 14, paddingBottom: 9 },
  virtualRow: { paddingHorizontal: 17, paddingBottom: 11 },
  virtualLine: { position: 'absolute', left: 29, top: 0, bottom: 0, width: 3, backgroundColor: '#E8D5C5' },
  filter: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 25 }, filterActive: { backgroundColor: '#C15E3D' },
  filterText: { color: '#503122', fontSize: 16 }, filterTextActive: { color: '#FFF9F2', fontWeight: '800' },
  day: { color: '#704630', fontSize: 16, fontWeight: '800', letterSpacing: 2 },
  momentRow: { flexDirection: 'row', alignItems: 'center', gap: 10 }, eventIcon: { width: 27, height: 27, zIndex: 1 },
  eventCard: { flex: 1, minHeight: 78, borderRadius: 19, backgroundColor: '#FFFDFA', paddingHorizontal: 13, paddingVertical: 10, gap: 4,
    shadowColor: '#A5775C', shadowOpacity: .05, shadowOffset: { width: 0, height: 2 }, shadowRadius: 8 },
  eventHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  mood: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  moodName: { fontSize: 13, fontWeight: '800', flexShrink: 1, textAlign: 'right' },
  time: { color: '#8A7061', fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  eventBody: { flexDirection: 'row', alignItems: 'center', gap: 10 }, avatar: { width: 38, height: 38, borderRadius: 19, overflow: 'hidden', backgroundColor: '#B87955', alignItems: 'center', justifyContent: 'center' },
  eventBodyWithItems: { alignItems: 'flex-start' },
  avatarImage: { width: '100%', height: '100%' },
  eventTextColumn: { flex: 1, gap: 2 }, description: { color: '#2D1A15', fontSize: 15.5, lineHeight: 21 },
  // The negative leading gutter clips only each wrapped line's first dot.
  // Dots stay attached to their icon/label, so none wrap onto a line alone;
  // native flex layout handles width/font changes without JS measurement.
  items: { overflow: 'hidden' },
  itemFlow: { flexDirection: 'row', flexWrap: 'wrap', marginLeft: -14, rowGap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%', minHeight: 26 },
  itemSeparator: { width: 14, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  itemDot: { color: '#ABA69D', fontSize: 15, lineHeight: 20 },
  itemImage: { width: 22, height: 22, marginRight: 5, flexShrink: 0 },
  itemFallback: { width: 22, marginRight: 5, textAlign: 'center', color: '#C15E3D', fontSize: 18 },
  itemLabel: { color: '#79675B', fontSize: 13.5, lineHeight: 20, flexShrink: 1 },
  empty: { padding: 25, alignItems: 'center', gap: 6 }, emptyTitle: { color: '#503122', fontSize: 19, fontWeight: '800' }, emptyCopy: { color: '#8A7061', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  retry: { alignItems: 'center', padding: 12 }, retryText: { color: '#A34C36', fontSize: 13 },
  more: { alignSelf: 'center', paddingHorizontal: 26, paddingVertical: 11, borderRadius: 20, backgroundColor: '#57352A' }, moreText: { color: '#FFF8EE', fontWeight: '700' },
});
