-- Food Paradise visit_day sync (Excel/desired -> Supabase)
-- Preview first:
-- select outlet_name, visit_day from outlets
-- where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name in (...);

begin;

update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = '29 Fresh Mart' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Thursday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Air Port Service' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Arora Departmental Store Vasant Kunj' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Basant Lal Store' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Batra Service' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Tuesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Batter Talks Barker Khanna Market' and visit_day is distinct from 'Tuesday';
update outlets set visit_day = 'Tuesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Beauty & Wellness' and visit_day is distinct from 'Tuesday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Bombay Fruit' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Bread And Bites' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Brij Store' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'British School' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Canada Embassy' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Tuesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Car Care In & Out' and visit_day is distinct from 'Tuesday';
update outlets set visit_day = 'Tuesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Chawla Store' and visit_day is distinct from 'Tuesday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Engeniar Cafe' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Tuesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Golden Bakery' and visit_day is distinct from 'Tuesday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Grocery Store' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Gulshan General Store I N A' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Gulshan store IIT' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Gupta Bros Aerocity' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Holistic Food Corner IIT' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Inder Store INA' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Jai Dev Store' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Jain Confectionery' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Joshi Xerox  II T' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Kumaon Hostel Yadav Store IIT' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Thursday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Laxmi Store' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Leh Laddakh' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Manav Snacks' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Medi Mart' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Narang Marche' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Thursday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Nathus Sweet' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Thursday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'National Departmental' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'New Shop' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'New Shop Adhchini' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Wednesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'New Shop Malviya Nagar' and visit_day is distinct from 'Wednesday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'PR Hospitality Service' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Pushpanjali Service' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Monday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Rajdhani Chatkare Foods IIT' and visit_day is distinct from 'Monday';
update outlets set visit_day = 'Friday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Servi Circle' and visit_day is distinct from 'Friday';
update outlets set visit_day = 'Saturday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Shakti Fruit' and visit_day is distinct from 'Saturday';
update outlets set visit_day = 'Tuesday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Shivam Store I N  A' and visit_day is distinct from 'Tuesday';
update outlets set visit_day = 'Thursday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Sidhie Vinayak Store' and visit_day is distinct from 'Thursday';
update outlets set visit_day = 'Thursday' where distributor_id = 'FOOD PARADISE-DELHI' and outlet_name = 'Swee & Baker' and visit_day is distinct from 'Thursday';

commit;

-- Verify
select outlet_name, visit_day
from outlets
where distributor_id = 'FOOD PARADISE-DELHI'
  and outlet_name in (
    '29 Fresh Mart','Air Port Service','Arora Departmental Store Vasant Kunj','Basant Lal Store',
    'Batra Service','Batter Talks Barker Khanna Market','Beauty & Wellness','Bombay Fruit',
    'Bread And Bites','Brij Store','British School','Canada Embassy','Car Care In & Out',
    'Chawla Store','Engeniar Cafe','Golden Bakery','Grocery Store','Gulshan General Store I N A',
    'Gulshan store IIT','Gupta Bros Aerocity','Holistic Food Corner IIT','Inder Store INA',
    'Jai Dev Store','Jain Confectionery','Joshi Xerox  II T','Kumaon Hostel Yadav Store IIT',
    'Laxmi Store','Leh Laddakh','Manav Snacks','Medi Mart','Narang Marche','Nathus Sweet',
    'National Departmental','New Shop','New Shop Adhchini','New Shop Malviya Nagar',
    'PR Hospitality Service','Pushpanjali Service','Rajdhani Chatkare Foods IIT','Servi Circle',
    'Shakti Fruit','Shivam Store I N  A','Sidhie Vinayak Store','Swee & Baker'
  )
order by outlet_name;
