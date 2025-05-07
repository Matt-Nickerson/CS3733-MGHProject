import MSBLogo from '/MSBlogo.png';

const Footer = () => {
    return(
        <footer className=" footer mt-auto bg-[#004170] text-white py-6 mt-10 w-full">
            <div className="flex justify-between items-center px-6" >
                <div>
            <p className="text-sm">&copy; 2025 Brigham and Women's Hospital. All rights reserved.</p>
            <div className="flex space-x-4 mt-2">
                <a href="/directory" className="hover:underline hover:decoration-[#F6BD38] text-sm">Directory</a>
                <a href="/credits" className="hover:underline hover:decoration-[#F6BD38] text-sm">Credits</a>
                <a href="/about" className="hover:underline hover:decoration-[#F6BD38] text-sm">About</a>
            </div>
            </div>
                <a href='/'>
                    <img src={MSBLogo} className="h-12 justify-right" alt="Mass Ganeral Brigham Logo" />
                </a>
        </div>
        </footer>
    );
};
export default Footer;