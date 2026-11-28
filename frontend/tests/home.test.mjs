import {test} from 'node:test';
import assert from 'node:assert/strict';
import {greeting, sortFriends} from '../src/services/home.js';

const at = (hour, minute = 0) => new Date(2026, 10, 27, hour, minute);

test('greeting follows the browser-local hour at each boundary', () => {
  assert.equal(greeting(at(4, 59)), 'Good evening');
  assert.equal(greeting(at(5)), 'Good morning');
  assert.equal(greeting(at(11, 59)), 'Good morning');
  assert.equal(greeting(at(12)), 'Good afternoon');
  assert.equal(greeting(at(17, 59)), 'Good afternoon');
  assert.equal(greeting(at(18)), 'Good evening');
  assert.equal(greeting(at(0)), 'Good evening');
});

test('friends list shows online friends first, then by name, without mutating input', () => {
  const input = [{display_name:'Zed', online:true}, {display_name:'Amy', online:false}, {display_name:'Bea', online:true}];
  assert.deepEqual(sortFriends(input).map(friend => friend.display_name), ['Bea', 'Zed', 'Amy']);
  assert.equal(input[0].display_name, 'Zed');
  assert.deepEqual(sortFriends(), []);
});

test('Home friends widget is searchable, opens a left-hand menu and is not sticky', async () => {
  const {readFileSync} = await import('node:fs');
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const widget = read('src/components/HomeFriends.vue'), css = read('css/cloud-theme.css'), page = read('src/views/DashboardView.vue');
  assert.match(widget, /View Profile/);
  assert.match(widget, /Invite to Study Room/);
  assert.match(widget, /type="search"/);
  assert.doesNotMatch(widget, />Manage</);
  assert.match(page, /<HomeFriends\/>/);
  assert.doesNotMatch(css, /\.home-widgets \{ position: sticky/);
});

test('Add Friends and Requests is a button in the friends panel that opens a popup without the friend list', async () => {
  const {readFileSync} = await import('node:fs');
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const widget = read('src/components/HomeFriends.vue'), drawer = read('src/components/FriendsDrawer.vue'), css = read('css/cloud-theme.css');
  assert.match(widget, /section-heading"><h2[^>]*>Friends<\/h2><button[^>]*id="home-friends"[^>]*>Add Friends and Requests</);
  assert.doesNotMatch(widget, /Add friends &amp; requests/);
  assert.match(drawer, /Add by username/);
  assert.match(drawer, /Friend requests/);
  assert.doesNotMatch(drawer, /friend-row|friend-tabs/);
  assert.match(css, /#friends-drawer \{\n  margin: auto;/);
  assert.match(css, /\.home-friend-row \{[^}]*justify-content: flex-start/);
});
