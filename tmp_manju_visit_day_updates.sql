-- Manju (MANJU-GURAGON) visit_day sync — 21 outlets
begin;

update outlets set visit_day = 'Saturday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Ak Foods NEEDS PAK PLACE' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Thursday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Complete Store DLF 2' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Friday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Froceries MG ROAD' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Friday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Garg Dastak SEC 51' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Garg Dastak SEC 67' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Saturday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Khaan Chacha . Sec.54' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Thursday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Kim-shin Fine Foods Pvt. Ltd. -' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Kiosk SEC 57' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Kwality Foods SEC 57' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Modern Mart SEC 31' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Friday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Muraliwala Daily Needs Sec. 31' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Saturday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Needs DLF 5' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Friday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Needs Mart . Laburnum' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Friday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Penguin Overseas -' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Monday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'RAMESH LAL (in & out convenes store) SEC 44' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Saturday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Shop Express Sec 47' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Saturday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'SHRI SHYAM GENERAL STORE SEC 47' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Saturday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Soul Food' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Thursday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'SSM Retail Private Limited SEC 55' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Monday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Svh Realty Estates Llp - Sec 83' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Friday' where distributor_id = 'MANJU-GURAGON' and outlet_name = 'Vita Fresh DLF 4' and visit_day is distinct from 'Friday';

commit;

-- Verify
select outlet_name, visit_day
from outlets
where distributor_id = 'MANJU-GURAGON'
  and outlet_name in (
    'Ak Foods NEEDS PAK PLACE',
    'Complete Store DLF 2',
    'Froceries MG ROAD',
    'Garg Dastak SEC 51',
    'Garg Dastak SEC 67',
    'Khaan Chacha . Sec.54',
    'Kim-shin Fine Foods Pvt. Ltd. -',
    'Kiosk SEC 57',
    'Kwality Foods SEC 57',
    'Modern Mart SEC 31',
    'Muraliwala Daily Needs Sec. 31',
    'Needs DLF 5',
    'Needs Mart . Laburnum',
    'Penguin Overseas -',
    'RAMESH LAL (in & out convenes store) SEC 44',
    'Shop Express Sec 47',
    'SHRI SHYAM GENERAL STORE SEC 47',
    'Soul Food',
    'SSM Retail Private Limited SEC 55',
    'Svh Realty Estates Llp - Sec 83',
    'Vita Fresh DLF 4'
  )
order by outlet_name;
