-- work_items.topic (AD-034): optional, short, one plain line, never a tax ID; staff may set it on insert only.
begin;
select tests.seed();

select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', 'Workers comp')$$), 'ok', 'topic takes a line label');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', null)$$), 'ok', 'topic may be null');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', repeat('x', 41))$$), 'error:23514',
  'topic refuses more than 40 characters');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', '')$$), 'error:23514', 'topic refuses an empty text');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', ' Auto')$$), 'error:23514',
  'topic refuses surrounding spaces');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', E'Auto\nmore')$$), 'error:23514',
  'topic refuses a second line');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', 'SSN 123-45-6789')$$), 'error:23514',
  'topic refuses an SSN');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', '12-3456789')$$), 'error:23514',
  'topic refuses an EIN');

-- Staff set it on insert (RLS still applies) and cannot change it afterwards.
select tests.act_as(tests.id('a_agent'));
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_a'), 'quote_request', 'Sample Person', 'Auto')$$), 'ok', 'staff may set topic on insert');
select tests.is(tests.try($$insert into public.work_items (office_id, type, label, topic)
  values (tests.id('office_b'), 'quote_request', 'Sample Person', 'Auto')$$), 'denied',
  'staff cannot insert into another office');
select tests.is(tests.try($$update public.work_items set topic = 'Home' where office_id = tests.id('office_a')$$),
  'denied', 'staff cannot change topic');
select tests.act_as_postgres();

rollback;
